import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { addDays, todayLocal } from '../src/shop/delivery.service';
import { api, bearer, createApp, login, nextPhone, SUPERADMIN } from './helpers';

/**
 * Buyurtma oqimi: mobil ilova → operator/superadmin (NEW) → tikuv sexiga yuborish (SENT_TO_WORKSHOP) →
 * sex tasdiqlaydi (ACCEPTED) → sex READY → operator DELIVERING → operator DELIVERED.
 */
describe('Buyurtma oqimi: operator → tikuv sexi (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let operator: string;
  let user: string;
  let sexA: { token: string; id: number };
  let sexB: { token: string; id: number };
  let kitId: number;
  let addressId: number;

  const as = (token: string) => ({
    get: (url: string) => api(app).get(url).set(bearer(token)),
    post: (url: string, body?: object) => api(app).post(url).set(bearer(token)).send(body),
    patch: (url: string, body?: object) => api(app).patch(url).set(bearer(token)).send(body),
    put: (url: string, body?: object) => api(app).put(url).set(bearer(token)).send(body),
  });

  async function workshop(workshopName: string) {
    const phone = nextPhone();
    const res = await as(admin)
      .post('/api/admin/workshops', { phone, password: 'tailor123', fullName: `${workshopName} rahbari`, workshopName })
      .expect(201);
    return { token: (await login(app, phone, 'tailor123')).accessToken, id: res.body.id as number };
  }

  async function placeOrder() {
    await as(user).post('/api/cart/items', { kitId, shirtSize: 'M' }).expect(201);
    const res = await as(user)
      .post('/api/orders/checkout', {
        addressId,
        deliveryDate: addDays(todayLocal(), 1),
        deliverySlot: '10:00-14:00',
        paymentMethod: 'CASH',
      })
      .expect(201);
    return res.body.id as number;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Category", "Club", "Kit", "Promocode", "Setting", "AuditLog" RESTART IDENTITY CASCADE',
    );
    admin = (await login(app, SUPERADMIN.phone, SUPERADMIN.password)).accessToken;
    // OPERATOR roli olib tashlandi — uning huquqlari endi SUPERADMIN'da (operator.controller.ts o'chirilgan)
    operator = admin;

    sexA = await workshop('Ipak Yo‘li Tikuv');
    sexB = await workshop('Chilonzor Sex');

    const reg = await api(app)
      .post('/api/auth/register')
      .send({ phone: nextPhone(), password: 'secret123', fullName: 'Aziz Karimov' })
      .expect(201);
    user = reg.body.accessToken;

    const club = await prisma.club.create({
      data: {
        name: 'Barcelona',
        league: 'LaLiga',
        season: '2026/27',
        code: 'FCB',
        markColor: '#a50044',
        kits: { create: [{ label: 'Uy', bgColor: '#a50044', textColor: '#ffffff' }] },
      },
      include: { kits: true },
    });
    kitId = club.kits[0].id;
    addressId = (await as(user).post('/api/addresses', { label: 'Uy', address: 'Yunusobod 4', latitude: 41.31, longitude: 69.28 }).expect(201)).body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  let orderId: number;

  it('mobil ilovadan kelgan buyurtma operator va superadminga NEW bo‘lib tushadi', async () => {
    orderId = await placeOrder();
    for (const token of [operator, admin]) {
      const res = await as(token).get('/api/admin/orders?status=NEW').expect(200);
      expect(res.body.items.map((o: { id: number }) => o.id)).toContain(orderId);
      expect(res.body.byStatus.NEW).toBe(1);
    }
    const detail = await as(operator).get(`/api/admin/orders/${orderId}`).expect(200);
    expect(detail.body).toMatchObject({ status: 'NEW', workshop: null });
    expect(detail.body.statusLogs).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: 'NEW', actorName: 'Aziz Karimov', actorRole: 'Foydalanuvchi' }),
    ]);
  });

  it('sex hali biriktirilmagan buyurtmani ko‘rmaydi va boshqara olmaydi', async () => {
    await as(sexA.token).get(`/api/workshop/orders/${orderId}`).expect(404);
    await as(sexA.token).post(`/api/workshop/orders/${orderId}/accept`).expect(404);
  });

  it('rollar: USER va TAILOR sexga yubora olmaydi, operator sex endpointlariga kira olmaydi', async () => {
    await as(user).post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexA.id }).expect(403);
    await as(sexA.token).post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexA.id }).expect(403);
    await as(operator).get('/api/workshop/orders').expect(403);
  });

  it('noto‘g‘ri sex: mavjud bo‘lmagan, TAILOR bo‘lmagan yoki bloklangan — 400', async () => {
    await as(operator).post(`/api/admin/orders/${orderId}/assign`, { workshopId: 99999 }).expect(400);
    const notTailor = await prisma.user.findFirstOrThrow({ where: { role: 'USER' } });
    await as(operator).post(`/api/admin/orders/${orderId}/assign`, { workshopId: notTailor.id }).expect(400);
    await as(admin).patch(`/api/admin/workshops/${sexB.id}`, { isActive: false }).expect(200);
    await as(operator).post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexB.id }).expect(400);
    await as(admin).patch(`/api/admin/workshops/${sexB.id}`, { isActive: true }).expect(200);
    sexB.token = (await login(app, (await prisma.user.findUniqueOrThrow({ where: { id: sexB.id } })).phone, 'tailor123')).accessToken;
  });

  it('operator sexga yuboradi → SENT_TO_WORKSHOP, mijozda "Buyurtma qabul qilindi"', async () => {
    const res = await as(operator)
      .post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexA.id, note: 'Ertaga tayyor bo‘lsin' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'SENT_TO_WORKSHOP', workshop: { id: sexA.id } });
    expect(res.body.statusLogs.at(-1)).toMatchObject({ toStatus: 'SENT_TO_WORKSHOP', note: 'Ertaga tayyor bo‘lsin', actorRole: 'Super admin' });

    const mine = await as(user).get(`/api/orders/${orderId}`).expect(200);
    expect(mine.body).toMatchObject({ status: 'SENT_TO_WORKSHOP', statusLabel: 'Buyurtma qabul qilindi', canCancel: false });
  });

  it('sex o‘z ro‘yxatida ko‘radi; boshqa sex ko‘rmaydi', async () => {
    const res = await as(sexA.token).get('/api/workshop/orders?status=SENT_TO_WORKSHOP').expect(200);
    expect(res.body).toMatchObject({ total: 1, byStatus: { SENT_TO_WORKSHOP: 1 } });
    expect(res.body.items[0]).toMatchObject({ id: orderId, customerName: 'Aziz Karimov', deliveryAddress: 'Yunusobod 4' });
    expect(res.body.items[0]).not.toHaveProperty('totalSum');
    expect((await as(sexB.token).get('/api/workshop/orders').expect(200)).body.total).toBe(0);
    await as(sexB.token).post(`/api/workshop/orders/${orderId}/accept`).expect(404);
  });

  it('tasdiqlanmagan buyurtmani bosishga o‘tkazib bo‘lmaydi', async () => {
    await as(sexA.token).patch(`/api/workshop/orders/${orderId}/status`, { status: 'PRINTING' }).expect(409);
  });

  it('sex rad etadi → operatorga NEW bo‘lib qaytadi, keyin boshqa sexga yuboriladi', async () => {
    await as(sexA.token).post(`/api/workshop/orders/${orderId}/reject`, {}).expect(400);
    const res = await as(sexA.token)
      .post(`/api/workshop/orders/${orderId}/reject`, { reason: 'Mato tugagan' })
      .expect(200);
    expect(res.body).toMatchObject({ id: orderId, status: 'NEW' });
    await as(sexA.token).get(`/api/workshop/orders/${orderId}`).expect(404);

    const detail = await as(operator).get(`/api/admin/orders/${orderId}`).expect(200);
    expect(detail.body).toMatchObject({ status: 'NEW', workshop: null });
    expect(detail.body.statusLogs.at(-1)).toMatchObject({ toStatus: 'NEW', note: 'Sex rad etdi: Mato tugagan' });

    await as(operator).post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexB.id }).expect(200);
  });

  it('sex tasdiqlaydi → ACCEPTED; endi qayta yuborish va mijoz bekor qilishi — 409', async () => {
    const res = await as(sexB.token).post(`/api/workshop/orders/${orderId}/accept`).expect(200);
    expect(res.body.status).toBe('ACCEPTED');
    await as(sexB.token).post(`/api/workshop/orders/${orderId}/accept`).expect(409);
    await as(sexB.token).post(`/api/workshop/orders/${orderId}/reject`, { reason: 'kech' }).expect(409);
    await as(operator).post(`/api/admin/orders/${orderId}/assign`, { workshopId: sexA.id }).expect(409);
    await as(user).post(`/api/orders/${orderId}/cancel`).expect(409);
  });

  it('sex faqat «tayyor» qiladi; yetkazishga operator chiqaradi', async () => {
    const path = `/api/workshop/orders/${orderId}/status`;
    // sex yetkazishga bera olmaydi, oraliq (eski) holatlar yopiq; DELIVERED/CANCELLED — DTO darajasida 400
    await as(sexB.token).patch(path, { status: 'DELIVERING' }).expect(409);
    await as(sexB.token).patch(path, { status: 'PRINTING' }).expect(409);
    await as(sexB.token).patch(path, { status: 'DELIVERED' }).expect(400);
    await as(sexB.token).patch(path, { status: 'CANCELLED' }).expect(400);

    const ready = await as(sexB.token).patch(path, { status: 'READY', note: 'Qadoqlandi' }).expect(200);
    expect(ready.body.status).toBe('READY');
    await as(sexB.token).patch(path, { status: 'READY' }).expect(409); // joyida emas
    await as(sexB.token).patch(path, { status: 'DELIVERING' }).expect(409);

    // mijoz ichki bosqichni ko'rmaydi — "jarayonda"
    const mine = await as(user).get(`/api/orders/${orderId}`).expect(200);
    expect(mine.body).toMatchObject({ status: 'READY', statusLabel: 'Buyurtma jarayonda' });

    const delivering = await as(operator).patch(`/api/admin/orders/${orderId}/status`, { status: 'DELIVERING' }).expect(200);
    expect(delivering.body.status).toBe('DELIVERING');
    const detail = await as(operator).get(`/api/admin/orders/${orderId}`).expect(200);
    expect(detail.body.statusLogs.map((l: { toStatus: string }) => l.toStatus)).toEqual([
      'NEW',
      'SENT_TO_WORKSHOP',
      'NEW',
      'SENT_TO_WORKSHOP',
      'ACCEPTED',
      'READY',
      'DELIVERING',
    ]);
  });

  it('operator yetkazildi deb yopadi; mijoz timeline va vaqtlarni ko‘radi', async () => {
    await as(operator).patch(`/api/admin/orders/${orderId}/status`, { status: 'DELIVERED' }).expect(200);
    const mine = await as(user).get(`/api/orders/${orderId}`).expect(200);
    expect(mine.body.status).toBe('DELIVERED');
    // mijozga 4 bosqich + yetkazildi: yuborildi → qabul qilindi → jarayonda → yetkazilmoqda → yetkazildi
    expect(mine.body.timeline.map((s: { status: string }) => s.status)).toEqual([
      'NEW',
      'SENT_TO_WORKSHOP',
      'ACCEPTED',
      'DELIVERING',
      'DELIVERED',
    ]);
    expect(mine.body.timeline.every((s: { done: boolean; at: string | null }) => s.done && s.at)).toBe(true);
    expect(mine.body.timeline.at(-1)).toMatchObject({ status: 'DELIVERED', current: true });
    expect(mine.body.timeline.at(-1).at).toBeTruthy();

    await as(sexB.token).patch(`/api/workshop/orders/${orderId}/status`, { status: 'DELIVERING' }).expect(409);

    // Sex paneli navbati (statuses=...) yetkazilgan tarixni yuklamaydi; to'liq ro'yxatda u bor
    const all = (await as(sexB.token).get('/api/workshop/orders').expect(200)).body.items.map((o: { id: number }) => o.id);
    const queue = (await as(sexB.token).get('/api/workshop/orders?statuses=SENT_TO_WORKSHOP,ACCEPTED,PRINTING,READY').expect(200)).body.items.map((o: { id: number }) => o.id);
    expect(all).toContain(orderId);
    expect(queue).not.toContain(orderId);
  });

  it('mijoz faqat admin qabul qilguncha bekor qila oladi: sexga yuborilgan («Qabul qilindi») buyurtma — 409', async () => {
    const fresh = await placeOrder();
    expect((await as(user).get(`/api/orders/${fresh}`).expect(200)).body.canCancel).toBe(true);
    await as(user).post(`/api/orders/${fresh}/cancel`).expect(200);

    const id = await placeOrder();
    await as(operator).post(`/api/admin/orders/${id}/assign`, { workshopId: sexA.id }).expect(200);
    const denied = await as(user).post(`/api/orders/${id}/cancel`).expect(409);
    expect(denied.body.message).toMatch(/qabul qilingan/);
    const res = await as(sexA.token).get(`/api/workshop/orders/${id}`).expect(200);
    expect(res.body.status).toBe('SENT_TO_WORKSHOP');
    await as(sexA.token).post(`/api/workshop/orders/${id}/accept`).expect(200);
  });

  it('har o‘tish audit jurnaliga yoziladi', async () => {
    const res = await as(admin).get('/api/admin/audit-log?search=Sex').expect(200);
    const actions = res.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(
      expect.arrayContaining(['Sex buyurtmani qabul qildi', 'Sex buyurtmani rad etdi', 'Sex: buyurtma tayyor']),
    );
  });
  it('sex paneli: production/stats faqat o‘z buyurtmalarini ko‘rsatadi; zaxira umumiy; /admin ga TAILOR kira olmaydi', async () => {
    const id = await placeOrder();
    await as(operator).post(`/api/admin/orders/${id}/assign`, { workshopId: sexA.id }).expect(200);
    await as(sexA.token).post(`/api/workshop/orders/${id}/accept`).expect(200);

    const prodA = await as(sexA.token).get('/api/workshop/production').expect(200);
    expect(prodA.body.columns.ACCEPTED.map((o: { id: number }) => o.id)).toContain(id);
    expect(prodA.body.activeCount).toBeGreaterThanOrEqual(1);
    const prodB = await as(sexB.token).get('/api/workshop/production').expect(200);
    const idsB = Object.values(prodB.body.columns as Record<string, { id: number }[]>).flatMap((col) => col.map((o) => o.id));
    expect(idsB).not.toContain(id);

    const stats = await as(sexA.token).get('/api/workshop/stats?days=7').expect(200);
    expect(stats.body.ordersCount).toBeGreaterThanOrEqual(1);
    expect(stats.body.dailyTrend).toHaveLength(7);

    await as(sexA.token)
      .put('/api/workshop/inventory', { items: [{ productType: 'TSHIRT', kitId, size: 'M', qty: 12 }] })
      .expect(200);
    const stock = await as(sexB.token).get('/api/workshop/inventory?productType=TSHIRT').expect(200);
    expect(stock.body).toEqual(expect.arrayContaining([expect.objectContaining({ kitId, size: 'M', qty: 12 })]));

    for (const path of ['/api/admin/orders', '/api/admin/inventory', '/api/admin/production', '/api/admin/dashboard']) {
      await as(sexA.token).get(path).expect(403);
    }
    for (const token of [user, operator]) {
      await as(token).get('/api/workshop/production').expect(403);
      await as(token).get('/api/workshop/inventory').expect(403);
    }
  });

  it('operator holat o‘tishlari: DELIVERED faqat DELIVERING dan, yakuniy holatdan qaytib bo‘lmaydi', async () => {
    const id = await placeOrder();
    await as(operator).post(`/api/admin/orders/${id}/assign`, { workshopId: sexA.id }).expect(200);
    await as(sexA.token).post(`/api/workshop/orders/${id}/accept`).expect(200);

    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'DELIVERED' }).expect(409);
    await as(sexA.token).patch(`/api/workshop/orders/${id}/status`, { status: 'READY' }).expect(200);
    // Tayyor buyurtma qayta qabul/sex bosqichiga qaytmaydi
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'ACCEPTED' }).expect(409);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'SENT_TO_WORKSHOP' }).expect(409);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'DELIVERING' }).expect(200);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'DELIVERED' }).expect(200);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'PRINTING' }).expect(409);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'RETURNED' }).expect(200);
    await as(operator).patch(`/api/admin/orders/${id}/status`, { status: 'NEW' }).expect(409);
  });
});
