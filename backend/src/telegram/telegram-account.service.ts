import { Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { asBotLang, orderStatusLabel } from './bot-texts';
import { RulesService } from '../shop/rules.service';

/**
 * Bot uchun hisob ma'lumotlari. Foydalanuvchi faqat tasdiqlangan Telegram ulanishi orqali aniqlanadi.
 */
@Injectable()
export class TelegramAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: RulesService,
  ) {}

  /** Ulangan, faol mijoz (xodim hisoblari botga ulanmaydi) yoki null */
  private async customer(telegramUserId: string) {
    const link = await this.prisma.telegramAccount.findUnique({
      where: { telegramUserId },
      select: { language: true, user: { select: { id: true, role: true, isActive: true } } },
    });
    const user = link?.user;
    return user && user.isActive && user.role === Role.USER ? { ...user, language: link.language } : null;
  }

  /** `status()` faqat menyu/til ko'rsatish uchun: balans yoki buyurtmalar soni qaytarilmaydi */
  async status(telegramUserId: string) {
    const user = await this.customer(telegramUserId);
    return user ? { linked: true as const, language: user.language } : { linked: false as const };
  }

  /** Bot tili: ulangan akkauntda va ochiq kirish so'rovlarida (ulanganda akkauntga o'tadi) saqlanadi */
  async setLanguage(telegramUserId: string, language: string) {
    await this.prisma.telegramAuthChallenge.updateMany({
      where: { telegramUserId, consumedAt: null, failedAt: null, expiresAt: { gt: new Date() } },
      data: { language },
    });
    const { count } = await this.prisma.telegramAccount.updateMany({ where: { telegramUserId }, data: { language } });
    return { linked: count > 0 };
  }

  async orders(telegramUserId: string) {
    const user = await this.customer(telegramUserId);
    if (!user) return { linked: false as const };
    const rows = await this.prisma.order.findMany({
      where: { customerId: user.id },
      orderBy: { id: 'desc' },
      take: 5,
      select: { id: true, code: true, status: true, totalSum: true, paymentStatus: true, createdAt: true },
    });
    return {
      linked: true as const,
      orders: rows.map((o) => ({ ...o, statusLabel: orderStatusLabel(o.status, asBotLang(user.language)) })),
    };
  }

  /** Aloqa ma'lumotlari faqat superadmin "Umumiy" sozlamasidan — o'ylab topilmaydi */
  async support() {
    const general = await this.rules.general();
    return {
      phone: general.supportPhone || null,
      telegram: general.supportTelegram || null,
      email: general.supportEmail || null,
      workHours: general.workHoursFrom && general.workHoursTo ? `${general.workHoursFrom}–${general.workHoursTo}` : null,
    };
  }
}
