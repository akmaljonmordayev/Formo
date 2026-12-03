import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditCategory, OrderStatus, Prisma, Role } from '@prisma/client';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditEntry, AuditService } from './audit.service';
import { AssignWorkshopDto, ListOrdersQueryDto, UpdateOrderStatusDto } from './dto/order.dto';
import { InventoryService } from './inventory.service';
import { OrderHistoryService } from './order-history.service';
import { WalletService } from '../wallet/wallet.service';
import { RangeInput, resolveRange, tashkentDayKey } from './dashboard-range';
import { CARD_AWAITING, CARD_QUEUE, cardUnpaid, isRevenue, REVENUE_WHERE } from './card-payments';

/** Workshop hali faol ishlab chiqarish bosqichida bo'lgan buyurtmalarga biriktirilgan holatlar.
 *  accounts.service.ts ham shu ro'yxatdan foydalanadi (workshop o'chirilganda tekshirish uchun) —
 *  ikki joyda alohida saqlansa, bittasi yangilanib ikkinchisi unutilib qolishi mumkin. */
export const ACTIVE_STATUSES: OrderStatus[] = [
  OrderStatus.SENT_TO_WORKSHOP,
  OrderStatus.ACCEPTED,
  OrderStatus.PRINTING,
  OrderStatus.READY,
  OrderStatus.DELIVERING,
];
const WORKSHOP_STAGES: OrderStatus[] = ACTIVE_STATUSES;
/** Buyurtma soniga kiradimi: bekor qilingan va hali to'lanmagan (muddati o'tsa bekor bo'ladigan) buyurtmalar sanalmaydi */
const isCounted = (status: OrderStatus) => status !== OrderStatus.CANCELLED && status !== OrderStatus.PENDING_PAYMENT;

export const include = {
  club: { select: { name: true } },
  items: { orderBy: { id: 'asc' } },
  workshop: { select: { id: true, fullName: true, workshopName: true, phone: true } },
} satisfies Prisma.OrderInclude;

export const detailInclude = {
  ...include,
  promocode: { select: { code: true } },
  statusLogs: { orderBy: { id: 'asc' } },
} satisfies Prisma.OrderInclude;

/** Operator sexga yubora oladigan holatlar: yangi yoki hali sex tasdiqlamagan (qayta biriktirish) */
const ASSIGNABLE: OrderStatus[] = [OrderStatus.NEW, OrderStatus.SENT_TO_WORKSHOP];
/** Ishlab chiqarish zanjiri tartibi: holat faqat oldinga siljiydi (Tayyor → Qabul qilindi kabi orqaga qaytish yo'q) */
export const PIPELINE: OrderStatus[] = [
  OrderStatus.NEW,
  OrderStatus.SENT_TO_WORKSHOP,
  OrderStatus.ACCEPTED,
  OrderStatus.PRINTING,
  OrderStatus.QUALITY_CHECK,
  OrderStatus.READY,
  OrderStatus.DELIVERING,
  OrderStatus.DELIVERED,
];

// Eski importlar (spec, workshop-orders.service) uchun
export { resolveRange, tashkentDayKey } from './dashboard-range';
export type { RangeInput } from './dashboard-range';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly history: OrderHistoryService,
    private readonly wallet: WalletService,
    private readonly inventory: InventoryService,
  ) {}

  async list(query: ListOrdersQueryDto) {
    const { search, status, statuses, paymentStatus, paymentMethod, workshopId, page = 1, limit = 20 } = query;
    const where: Prisma.OrderWhereInput = {};
    // Usul berilmasa (oddiy Buyurtmalar sahifasi) — kartadan to'lov navbatidagilar alohida sahifada.
    // Qidiruvda esa (kod/telefon bo'yicha) ular ham topiladi — buyurtma "yo'qolib" qolmasin
    const scope: Prisma.OrderWhereInput = paymentMethod ? { paymentMethod } : { NOT: CARD_QUEUE };
    if (paymentMethod || !search) where.AND = [scope];
    if (status) where.status = status;
    else if (statuses?.length) where.status = { in: statuses };
    if (workshopId) where.workshopId = workshopId;
    if (paymentStatus) where.paymentStatus = paymentStatus;
    if (search) {
      const digits = search.replace(/\D/g, '');
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { customerName: { contains: search, mode: 'insensitive' } },
        ...(digits ? [{ customerPhone: { contains: digits } }] : []),
      ];
    }

    const [[items, total], counts, payments] = await Promise.all([
      this.prisma.$transaction([
        this.prisma.order.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
          include,
        }),
        this.prisma.order.count({ where }),
      ]),
      this.prisma.order.groupBy({ by: ['status'], where: scope, _count: { _all: true } }),
      // Bekor qilingan buyurtmalar tushum/kutilayotgan summaga kirmaydi
      this.prisma.order.groupBy({
        by: ['paymentStatus'],
        where: { status: { not: OrderStatus.CANCELLED } },
        _sum: { totalSum: true },
      }),
    ]);
    // Menyudagi "Kartadan to'lovchilar": navbatdagi barcha buyurtmalar va ulardan qo'ng'iroq kutayotganlari (to'lanmagan)
    const [cardQueue, cardAwaiting] = await Promise.all([
      this.prisma.order.count({ where: CARD_QUEUE }),
      this.prisma.order.count({ where: CARD_AWAITING }),
    ]);

    const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Record<string, number>;
    const paymentTotals = Object.fromEntries(payments.map((p) => [p.paymentStatus, p._sum.totalSum ?? 0])) as Record<string, number>;
    return { items, total, page, limit, byStatus, paymentTotals, cardQueue, cardAwaiting };
  }

  async get(id: number) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: detailInclude });
    if (!order) throw new NotFoundException('Buyurtma topilmadi');
    return order;
  }

  /** Operator buyurtmani tekshirib, tikuv sexiga yuboradi (yoki hali tasdiqlanmagan bo'lsa boshqa sexga o'tkazadi) */
  async assign(id: number, dto: AssignWorkshopDto, actor: NonNullable<AuditEntry['actor']>, ip?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: { status: true, code: true, paymentMethod: true, paymentStatus: true },
    });
    if (!order) throw new NotFoundException('Buyurtma topilmadi');
    if (cardUnpaid(order)) throw new ConflictException("Kartadan to'lov hali tasdiqlanmagan — avval «To'landi» deb belgilang");
    if (!ASSIGNABLE.includes(order.status)) {
      throw new ConflictException(
        order.status === OrderStatus.PENDING_PAYMENT
          ? "Buyurtma hali to'lanmagan"
          : 'Buyurtmani faqat NEW yoki SENT_TO_WORKSHOP holatida sexga yuborish mumkin',
      );
    }
    const workshop = await this.prisma.user.findFirst({
      where: { id: dto.workshopId, role: Role.TAILOR },
      select: { isActive: true, workshopName: true, fullName: true },
    });
    if (!workshop) throw new BadRequestException('Tikuv sexi topilmadi');
    if (!workshop.isActive) throw new BadRequestException('Tikuv sexi bloklangan');

    await this.prisma.$transaction(async (tx) => {
      // Shu orada holat o'zgargan bo'lsa (mijoz bekor qildi, sex qabul qildi) — yozilmaydi
      const { count } = await tx.order.updateMany({
        // to'lov holati ham shart: shu orada "to'landi" bekor qilinmagan bo'lsin
        where: { id, status: order.status, paymentStatus: order.paymentStatus },
        data: { status: OrderStatus.SENT_TO_WORKSHOP, workshopId: dto.workshopId },
      });
      if (!count) throw new ConflictException("Buyurtma holati hozirgina o'zgardi, qayta urinib ko'ring");
      await this.history.record({ orderId: id, from: order.status, to: OrderStatus.SENT_TO_WORKSHOP, actor, note: dto.note }, tx);
    });

    await this.audit.log({
      actor,
      action: `Buyurtma sexga yuborildi: ${workshop.workshopName || workshop.fullName}`,
      category: AuditCategory.ORDER,
      context: order.code,
      ip,
    });
    return this.get(id);
  }

  async updateStatus(id: number, dto: UpdateOrderStatusDto, actor: AuditEntry['actor'], ip?: string) {
    const current = await this.prisma.order.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Buyurtma topilmadi');
    this.assertTransition(current, dto);
    // Sex faqat o'zgarayotgan bo'lsa tekshiriladi (bloklangan sexdagi buyurtmani bekor qilish mumkin bo'lsin)
    if (dto.workshopId != null && dto.workshopId !== current.workshopId) {
      const workshop = await this.prisma.user.findFirst({
        where: { id: dto.workshopId, role: Role.TAILOR, isActive: true },
        select: { id: true },
      });
      if (!workshop) throw new BadRequestException('Tikuv sexi topilmadi');
    }

    const order = await this.prisma.$transaction(async (tx) => {
      // Holat shartli yangilanadi: shu orada sex/boshqa operator o'zgartirgan bo'lsa — 409
      const { count } = await tx.order.updateMany({
        where: { id, status: current.status },
        data: { status: dto.status, ...(dto.workshopId !== undefined && { workshopId: dto.workshopId }) },
      });
      if (!count) throw new ConflictException('Buyurtma holati shu orada o‘zgardi — sahifani yangilang');
      const updated = await tx.order.findUniqueOrThrow({ where: { id }, include });
      if (current.status !== dto.status) {
        await this.history.record({ orderId: id, from: current.status, to: dto.status, actor, note: dto.note }, tx);
        // Bekor qilingan buyurtmaning promokod ishlatilishi qaytadi (mijoz bekor qilgandagi kabi)
        if (dto.status === OrderStatus.CANCELLED && current.promocodeId) {
          await tx.promocode.updateMany({
            where: { id: current.promocodeId, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }
        // Balansdan to'langan buyurtma bekor qilinsa yoki qaytarilsa — pul mijoz balansiga bir marta qaytadi
        if (dto.status === OrderStatus.CANCELLED || dto.status === OrderStatus.RETURNED) {
          // checkout paytida kamaytirilgan zaxira endi orqaga qaytadi
          await this.inventory.restore(tx, updated.items);
          if (await this.wallet.refundOrder(tx, id, actor?.id ?? null)) {
            return tx.order.findUniqueOrThrow({ where: { id }, include });
          }
        }
      }
      return updated;
    });

    await this.audit.log({
      actor,
      action: dto.status === OrderStatus.CANCELLED ? 'Buyurtma bekor qilindi' : "Buyurtma holati o'zgartirildi",
      category: AuditCategory.ORDER,
      context: order.code,
      ip,
    });

    return order;
  }

  /** Yakuniy holatdan qaytib bo'lmaydi; DELIVERED faqat yetkazishdan keyin; sex bosqichlari sexsiz bo'lmaydi */
  private assertTransition(
    current: { status: OrderStatus; workshopId: number | null } & Parameters<typeof cardUnpaid>[0],
    dto: UpdateOrderStatusDto,
  ) {
    // Kartaga pul tushmaguncha buyurtma ishlab chiqarishga o'tmaydi (faqat bekor qilish mumkin)
    if (cardUnpaid(current) && dto.status !== current.status && dto.status !== OrderStatus.CANCELLED) {
      throw new ConflictException("Kartadan to'lov hali tasdiqlanmagan — avval «To'landi» deb belgilang");
    }
    // Sexni almashtirish faqat sexga yuborish bosqichida (assign qoidalari bilan bir xil): to'lanmagan buyurtma
    // sexga bog'lanmasin, tikilayotgan buyurtma esa tarixsiz va sexga xabarsiz boshqa sexga o'tib ketmasin
    if (dto.workshopId !== undefined && dto.workshopId !== current.workshopId) {
      if (!ASSIGNABLE.includes(current.status) || dto.status !== OrderStatus.SENT_TO_WORKSHOP) {
        throw new ConflictException('Sexni faqat NEW yoki SENT_TO_WORKSHOP holatidagi buyurtmada, sexga yuborish orqali almashtirish mumkin');
      }
    }
    if (dto.status === current.status) return;
    // To'lov kutish holatiga qaytarish mumkin emas: to'langan buyurtma muddati o'tib bekor bo'lishi mumkin edi
    if (dto.status === OrderStatus.PENDING_PAYMENT) {
      throw new ConflictException("Buyurtmani to'lov kutish holatiga qaytarib bo'lmaydi");
    }
    // To'lanmagan onlayn buyurtma ishlab chiqarishga o'tib ketmasin (faqat bekor qilish mumkin)
    if (current.status === OrderStatus.PENDING_PAYMENT && dto.status !== OrderStatus.CANCELLED) {
      throw new ConflictException("Buyurtma hali to'lanmagan — faqat bekor qilish mumkin");
    }
    if (current.status === OrderStatus.CANCELLED || current.status === OrderStatus.RETURNED) {
      throw new ConflictException(`Buyurtma ${current.status} holatida — o'zgartirib bo'lmaydi`);
    }
    if (current.status === OrderStatus.DELIVERED && dto.status !== OrderStatus.RETURNED) {
      throw new ConflictException("Yetkazilgan buyurtmani faqat qaytarilgan (RETURNED) deb belgilash mumkin");
    }
    // Zanjirda orqaga qaytish taqiqlangan: tayyor buyurtma qayta sexga/qabulga tushmaydi
    const from = PIPELINE.indexOf(current.status);
    const to = PIPELINE.indexOf(dto.status);
    if (from !== -1 && to !== -1 && to < from) {
      throw new ConflictException("Buyurtma holatini orqaga qaytarib bo'lmaydi");
    }
    if (dto.status === OrderStatus.DELIVERED && current.status !== OrderStatus.DELIVERING) {
      throw new ConflictException('Yetkazildi deb faqat yetkazishdagi (DELIVERING) buyurtmani belgilash mumkin');
    }
    if (WORKSHOP_STAGES.includes(dto.status) && (dto.workshopId ?? current.workshopId) == null) {
      throw new BadRequestException("Bu holat uchun tikuv sexi kerak — avval buyurtmani sexga yuboring (assign)");
    }
  }

  /** Dashboard/hisobotlar uchun berilgan davr bo'yicha xom buyurtmalar — aggregatsiya shu ustida hisoblanadi */
  private ordersSince(from: Date, to?: Date) {
    return this.prisma.order.findMany({
      where: { createdAt: { gte: from, ...(to && { lte: to }) } },
      select: {
        id: true,
        totalSum: true,
        deliverySum: true,
        status: true,
        paymentMethod: true,
        paymentStatus: true,
        productType: true,
        createdAt: true,
      },
    });
  }

  /** Davr: `all` (birinchi buyurtmadan), `from`+`to` (YYYY-MM-DD, UTC kunlari, ikkalasi ham kiradi) yoki oxirgi `days` kun */
  private async range(range: RangeInput) {
    const first = range.all
      ? await this.prisma.order.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } })
      : null;
    const r = resolveRange(range, first?.createdAt);
    return { ...r, all: Boolean(range.all) };
  }

  /** Oldingi davr — xuddi shu uzunlikdagi, darhol undan oldingi oraliq; "butun davr"da solishtirish yo'q (null) */
  private previousOrders({ from, to, all }: { from: Date; to?: Date; all: boolean }) {
    if (all) return null;
    const prevFrom = new Date(from.getTime() - ((to ?? new Date()).getTime() - from.getTime()));
    return this.prisma.order.findMany({
      where: { createdAt: { gte: prevFrom, lt: from } },
      select: { totalSum: true, status: true, paymentMethod: true, paymentStatus: true },
    });
  }

  async dashboardStats(range: RangeInput) {
    const r = await this.range(range);
    const { from, to, dayKeys } = r;

    const [current, previous, lateCount] = await Promise.all([
      this.ordersSince(from, to),
      this.previousOrders(r),
      this.prisma.order.count({
        where: {
          status: { in: [OrderStatus.ACCEPTED, OrderStatus.PRINTING] },
          // "muddatga 3 soatdan kam" — qabul qilingandan 21 soatdan ko'p o'tgan, hali tayyor bo'lmagan vazifalar
          createdAt: { lt: new Date(Date.now() - 21 * 60 * 60 * 1000) },
        },
      }),
    ]);

    const ordersCount = current.filter((o) => isCounted(o.status)).length;
    const revenue = current.filter(isRevenue).reduce((s, o) => s + o.totalSum, 0);

    const [activeCount, capacityAgg] = await Promise.all([
      this.prisma.order.count({ where: { status: { in: ACTIVE_STATUSES } } }),
      this.prisma.user.aggregate({ where: { role: 'TAILOR', isActive: true }, _sum: { dailyCapacity: true } }),
    ]);
    const capacity = capacityAgg._sum.dailyCapacity ?? 0;
    const dailyTrend = this.groupByDay(current, dayKeys);

    return {
      ordersCount,
      ordersDeltaPct: previous ? pctDelta(ordersCount, previous.filter((o) => isCounted(o.status)).length) : null,
      revenue,
      revenueDeltaPct: previous ? pctDelta(revenue, revenueOf(previous)) : null,
      activeCount,
      capacity,
      loadPct: capacity ? Math.round((activeCount / capacity) * 100) : null,
      lateCount,
      dailyTrend,
    };
  }

  async financeStats(range: RangeInput) {
    const r = await this.range(range);
    const [current, previous] = await Promise.all([this.ordersSince(r.from, r.to), this.previousOrders(r)]);

    const revenueOrders = current.filter(isRevenue);
    const revenue = revenueOrders.reduce((s, o) => s + o.totalSum, 0);
    const refundedOrders = current.filter((o) => o.status === OrderStatus.RETURNED);
    const refunded = refundedOrders.reduce((s, o) => s + o.totalSum, 0);

    const byMethod: Record<string, { count: number; sum: number }> = {};
    for (const o of revenueOrders) {
      const key = o.paymentMethod;
      byMethod[key] ??= { count: 0, sum: 0 };
      byMethod[key].count += 1;
      byMethod[key].sum += o.totalSum;
    }

    return {
      revenue,
      revenueDeltaPct: previous ? pctDelta(revenue, revenueOf(previous)) : null,
      // Sotilgan (tushumga kirgan) buyurtmalar soni va o'rtacha chek
      ordersCount: revenueOrders.length,
      avgCheck: revenueOrders.length ? Math.round(revenue / revenueOrders.length) : 0,
      refunded,
      refundedCount: refundedOrders.length,
      byMethod,
      dailyTrend: this.groupByDay(current, r.dayKeys),
    };
  }

  async reportsStats(days: number) {
    // Dashboard bilan bir xil davr (butun Toshkent kunlari) va bir xil hisob qoidalari
    const r = await this.range({ days });
    const [current, previous] = await Promise.all([this.ordersSince(r.from, r.to), this.previousOrders(r)]);

    const revenueOrders = current.filter(isRevenue);
    const revenue = revenueOrders.reduce((s, o) => s + o.totalSum, 0);
    const ordersCount = current.filter((o) => isCounted(o.status)).length;
    const prevOrdersCount = (previous ?? []).filter((o) => isCounted(o.status)).length;

    const byProductType: Record<string, number> = {};
    for (const o of revenueOrders) {
      byProductType[o.productType] = (byProductType[o.productType] ?? 0) + o.totalSum;
    }

    return {
      revenue,
      revenueDeltaPct: pctDelta(revenue, revenueOf(previous ?? [])),
      ordersCount,
      ordersDeltaPct: pctDelta(ordersCount, prevOrdersCount),
      // O'rtacha chek — tushumga kirgan buyurtmalar bo'yicha (Moliya sahifasi bilan bir xil)
      avgCheck: revenueOrders.length ? Math.round(revenue / revenueOrders.length) : 0,
      byProductType,
    };
  }

  /**
   * Qaysi forma nechta va qaysi o'lchamda sotilgan (bekor qilingan/to'lanmagan buyurtmalar kirmaydi).
   * Superadmin — barcha buyurtmalar; tikuv sexi — faqat o'ziga biriktirilganlar va summasiz.
   */
  async kitSales(range: RangeInput, viewer: AuthUser) {
    const r = await this.range(range);
    const tailor = viewer.role === Role.TAILOR;
    const items = await this.prisma.orderItem.findMany({
      where: {
        order: {
          createdAt: { gte: r.from, ...(r.to && { lte: r.to }) },
          ...REVENUE_WHERE,
          ...(tailor && { workshopId: viewer.id }),
        },
      },
      select: { kitId: true, kitDesignId: true, clubName: true, kitLabel: true, shirtSize: true, quantity: true, totalPrice: true },
    });

    const kits = new Map<string, { name: string; type: string; quantity: number; revenue: number | null; sizes: Record<string, number> }>();
    const sizes = new Map<string, number>();
    for (const it of items) {
      const type = it.kitId != null ? 'CLUB_KIT' : it.kitDesignId != null ? 'KIT_DESIGN' : 'CUSTOM_DESIGN';
      const key = it.kitId != null ? `kit:${it.kitId}` : it.kitDesignId != null ? `design:${it.kitDesignId}` : 'custom';
      // "O'z dizayni" qatorlari bitta guruh — nomini panel o'z tilida ko'rsatadi
      const name = type === 'CUSTOM_DESIGN' ? '' : [it.clubName, it.kitLabel].filter(Boolean).join(' · ');
      const row = kits.get(key) ?? { name, type, quantity: 0, revenue: tailor ? null : 0, sizes: {} };
      row.quantity += it.quantity;
      if (row.revenue !== null) row.revenue += it.totalPrice;
      row.sizes[it.shirtSize] = (row.sizes[it.shirtSize] ?? 0) + it.quantity;
      kits.set(key, row);
      sizes.set(it.shirtSize, (sizes.get(it.shirtSize) ?? 0) + it.quantity);
    }

    return {
      from: tashkentDayKey(r.from),
      to: tashkentDayKey(r.to ?? new Date()),
      totalQuantity: items.reduce((s, it) => s + it.quantity, 0),
      totalRevenue: tailor ? null : items.reduce((s, it) => s + it.totalPrice, 0),
      kits: [...kits.values()].sort((a, b) => b.quantity - a.quantity),
      sizes: [...sizes.entries()].map(([size, quantity]) => ({ size, quantity })).sort((a, b) => b.quantity - a.quantity),
    };
  }

  /** "Ishlab chiqarish" kanban: workshop (sex) bo'yicha yuk va 3 ustunli bosqichlar */
  async production() {
    const [workshops, printingOrders] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: 'TAILOR', isActive: true },
        select: {
          id: true,
          fullName: true,
          workshopName: true,
          dailyCapacity: true,
          _count: { select: { ordersAsWorkshop: { where: { status: { in: ACTIVE_STATUSES } } } } },
        },
      }),
      this.prisma.order.findMany({
        where: {
          status: {
            in: [OrderStatus.SENT_TO_WORKSHOP, OrderStatus.ACCEPTED, OrderStatus.PRINTING, OrderStatus.READY],
          },
        },
        orderBy: { createdAt: 'asc' },
        include,
      }),
    ]);

    const lateCount = printingOrders.filter(
      (o) =>
        o.status !== OrderStatus.READY &&
        o.status !== OrderStatus.SENT_TO_WORKSHOP &&
        o.createdAt < new Date(Date.now() - 21 * 60 * 60 * 1000),
    ).length;

    return {
      workshops: workshops.map((w) => ({
        id: w.id,
        name: w.workshopName || w.fullName,
        activeCount: w._count.ordersAsWorkshop,
        capacity: w.dailyCapacity ?? null,
        loadPct: w.dailyCapacity ? Math.round((w._count.ordersAsWorkshop / w.dailyCapacity) * 100) : null,
      })),
      lateCount,
      columns: {
        // Sexga biriktirilgan, sex hali "Qabul qilish"ni bosmagan buyurtmalar — birinchi ustun (navbat) bilan birga
        ACCEPTED: printingOrders.filter((o) => o.status === OrderStatus.ACCEPTED || o.status === OrderStatus.SENT_TO_WORKSHOP),
        PRINTING: printingOrders.filter((o) => o.status === OrderStatus.PRINTING),
        READY: printingOrders.filter((o) => o.status === OrderStatus.READY),
      },
    };
  }

  /** Har kun uchun: buyurtmalar soni (bekor qilinganlarsiz) va tushum (isRevenue — yuqoridagi "Tushum" bilan bir xil) */
  private groupByDay(orders: (Parameters<typeof isRevenue>[0] & { totalSum: number; createdAt: Date })[], dayKeys: string[]) {
    const buckets = new Map(dayKeys.map((k) => [k, { date: k, count: 0, revenue: 0 }]));
    for (const o of orders) {
      const b = buckets.get(tashkentDayKey(o.createdAt));
      if (!b) continue;
      if (isCounted(o.status)) b.count++;
      if (isRevenue(o)) b.revenue += o.totalSum;
    }
    return Array.from(buckets.values());
  }
}

const revenueOf = (orders: (Parameters<typeof isRevenue>[0] & { totalSum: number })[]) =>
  orders.filter(isRevenue).reduce((s, o) => s + o.totalSum, 0);

function pctDelta(current: number, previous: number) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}
