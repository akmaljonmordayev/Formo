import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { api, bearer, createApp, login, nextPhone, SUPERADMIN } from './helpers';

/**
 * Mijoz ilovani chetlab, so'rovni qo'lda (konsol, Postman, proxy) o'zgartirib yuborsa: narx, to'lov holati,
 * rol va begona buyurtmalar serverda himoyalangan bo'lishi shart. Har bir test — real HTTP so'rov.
 */
describe('So‘rovni qo‘lda o‘zgartirish hujumlari (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let user: string;
  let userId: number;
  let other: string;
  let kitId: number;
  let addressId: number;
  let orderId: number;

  const as = (token: string) => ({
    get: (url: string) => api(app).get(url).set(bearer(token)),
    post: (url: string, body?: object) => api(app).post(url).set(bearer(token)).send(body),
    patch: (url: string, body?: object) => api(app).patch(url).set(bearer(token)).send(body),
    put: (url: string, body?: object) => api(app).put(url).set(bearer(token)).send(body),
    delete: (url: string) => api(app).delete(url).set(bearer(token)),
  });

  async function register(fullName: string) {
    const res = await api(app).post('/api/auth/register').send({ phone: nextPhone(), password: 'secret123', fullName }).expect(201);
    return { token: res.body.accessToken as string, id: res.body.user.id as number };
  }

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await prisma.$executeRawUnsafe('TRUNCATE "Category", "Club", "Kit", "Promocode", "Setting", "AuditLog" RESTART IDENTITY CASCADE');
    admin = (await login(app, SUPERADMIN.phone, SUPERADMIN.password)).accessToken;
    ({ token: user, id: userId } = await register('Hujumchi Mijoz'));
    ({ token: other } = await register('Boshqa Mijoz'));

    const category = await as(admin).post('/api/admin/categories', { name: 'Tamper Liga' }).expect(201);
    const club = await as(admin)
      .post('/api/admin/clubs', {
        name: 'Tamper FC',
        categoryId: category.body.id,
        season: '2026/27',
        code: 'TF',
        markColor: '#ffffff',
        kits: [{ label: 'Uy', bgColor: '#ffffff', textColor: '#000000', sizes: ['M', 'L'] }],
      })
      .expect(201);
    kitId = club.body.kits[0].id;
    const address = await as(user).post('/api/addresses', { label: 'Uy', address: 'Yunusobod, Amir Temur 108' }).expect(201);
    addressId = address.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Savat: narxni mijoz belgilay olmaydi', () => {
    it.each([
      ['unitPrice', { unitPrice: 1 }],
      ['totalPrice', { totalPrice: 1 }],
      ['price', { price: 0 }],
      ['shirtPrice', { shirtPrice: 1 }],
      ['discount', { discount: 999999 }],
      ['userId (begona savat)', { userId: 1 }],
    ])('qo‘shimcha maydon %s — 400', async (_name, extra) => {
      await as(user).post('/api/cart/items', { kitId, shirtSize: 'L', ...extra }).expect(400);
    });

    it.each([0, -1, 21, 1.5, '2; DROP TABLE'])('noto‘g‘ri son (%p) — 400', async (quantity) => {
      await as(user).post('/api/cart/items', { kitId, shirtSize: 'L', quantity }).expect(400);
    });

    it('narx serverdagi jadvaldan hisoblanadi', async () => {
      const res = await as(user).post('/api/cart/items', { kitId, shirtSize: 'L', printName: 'AZIZ', printNumber: '10', quantity: 2 }).expect(201);
      expect(res.body.items[0]).toMatchObject({ unitPrice: 189000, totalPrice: 378000 });
    });

    it('begona savat qatorini o‘zgartirib/o‘chirib bo‘lmaydi', async () => {
      const line = (await as(user).get('/api/cart').expect(200)).body.items[0].id;
      await as(other).patch(`/api/cart/items/${line}`, { quantity: 1 }).expect(404);
      await as(other).delete(`/api/cart/items/${line}`).expect(404);
      expect((await as(user).get('/api/cart').expect(200)).body.items[0].quantity).toBe(2);
    });
  });

  describe('Checkout: summa, holat va to‘lov holati body orqali o‘zgarmaydi', () => {
    it.each([
      ['totalSum', { totalSum: 1 }],
      ['total', { total: 1 }],
      ['status', { status: 'DELIVERED' }],
      ['paymentStatus', { paymentStatus: 'PAID' }],
      ['customerId', { customerId: 1 }],
      ['discountSum', { discountSum: 378000 }],
    ])('qo‘shimcha maydon %s — 400, buyurtma ochilmaydi', async (_name, extra) => {
      await as(user).post('/api/orders/checkout', { addressId, paymentMethod: 'CARD', ...extra }).expect(400);
      expect(await prisma.order.count({ where: { customerId: userId } })).toBe(0);
    });

    it.each(['BALANCE', 'CLICK', 'PAYME'])('yangi buyurtmada %s usuli — 400 (faqat karta/naqd)', async (paymentMethod) => {
      await as(user).post('/api/orders/checkout', { addressId, paymentMethod }).expect(400);
    });

    it('begona manzil bilan buyurtma — 404', async () => {
      await as(other).post('/api/cart/items', { kitId, shirtSize: 'M' }).expect(201);
      await as(other).post('/api/orders/checkout', { addressId, paymentMethod: 'CARD' }).expect(404);
    });

    it('karta buyurtmasi: narx serverda, to‘lov PENDING — mijoz o‘zi PAID qila olmaydi', async () => {
      const res = await as(user).post('/api/orders/checkout', { addressId, paymentMethod: 'CARD' }).expect(201);
      orderId = res.body.id;
      expect(res.body).toMatchObject({ status: 'NEW', paymentStatus: 'PENDING' });
      expect(res.body.summary.subtotal).toBe(378000);

      // Demo tasdiqlash faqat PENDING_PAYMENT (va dev) uchun; karta buyurtmasini "to'landi" qilib bo'lmaydi
      await as(user).post(`/api/orders/${orderId}/payment/confirm`).expect((r) => expect([403, 409]).toContain(r.status));
      await as(user).post(`/api/orders/${orderId}/payment/balance`).expect(409);
      await as(user).post(`/api/admin/orders/${orderId}/card-paid`).expect(403);
      await as(user).patch(`/api/admin/orders/${orderId}/status`, { status: 'DELIVERED' }).expect(403);

      const saved = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(saved).toMatchObject({ paymentStatus: 'PENDING', status: 'NEW', totalSum: res.body.summary.total });
    });

    it('to‘lov usulini balans/Click ga almashtirib bo‘lmaydi', async () => {
      await as(user).patch(`/api/orders/${orderId}/payment-method`, { paymentMethod: 'BALANCE' }).expect(400);
      await as(user).patch(`/api/orders/${orderId}/payment-method`, { paymentMethod: 'CLICK' }).expect(400);
    });

    it('yetkazilmagan buyurtmani "qabul qildim" deb yopib bo‘lmaydi', async () => {
      await as(user).post(`/api/orders/${orderId}/received`).expect(409);
      expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('NEW');
    });

    it('begona buyurtma: ko‘rish, bekor qilish, to‘lash — 404', async () => {
      await as(other).get(`/api/orders/${orderId}`).expect(404);
      await as(other).post(`/api/orders/${orderId}/cancel`).expect(404);
      await as(other).post(`/api/orders/${orderId}/payment/confirm`).expect((r) => expect([403, 404]).toContain(r.status));
      await as(other).post(`/api/orders/${orderId}/payment/balance`).expect(404);
      await as(other).patch(`/api/orders/${orderId}/payment-method`, { paymentMethod: 'CASH' }).expect(404);
      await as(other).post(`/api/orders/${orderId}/received`).expect(404);
    });

    it.each(['0', '-1', 'abc', '1 OR 1=1', '99999999999999999999'])('noto‘g‘ri id (%s) — 400', async (id) => {
      await as(user).get(`/api/orders/${encodeURIComponent(id)}`).expect(400);
    });
  });

  describe('Profil: rol, balans va boshqa maxfiy maydonlarni o‘zgartirib bo‘lmaydi', () => {
    it.each([
      ['role', { role: 'SUPERADMIN' }],
      ['balance', { balance: 10_000_000 }],
      ['isActive', { isActive: true }],
      ['phone', { phone: '+998901111111' }],
      ['passwordHash', { passwordHash: 'x' }],
      ['id', { id: 1 }],
    ])('PATCH /auth/me %s — 400', async (_name, body) => {
      await as(user).patch('/api/auth/me', body).expect(400);
    });

    it('rol va balans bazada o‘zgarmadi', async () => {
      const me = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      expect(me).toMatchObject({ role: 'USER', balance: 0, isActive: true });
    });

    it('ro‘yxatdan o‘tishda rol yuborib bo‘lmaydi', async () => {
      await api(app).post('/api/auth/register').send({ phone: nextPhone(), password: 'secret123', fullName: 'X', role: 'SUPERADMIN' }).expect(400);
    });
  });

  describe('Rol chegaralari: mijoz tokeni admin/sex/ichki API ga kirmaydi', () => {
    it.each([
      ['get', '/api/admin/orders'],
      ['get', '/api/admin/users'],
      ['get', '/api/admin/settings'],
      ['get', '/api/admin/pricing'],
      ['get', '/api/admin/promocodes'],
      ['get', '/api/admin/audit-log'],
      ['get', '/api/admin/diagnostics/request'],
      ['get', '/api/workshop/orders'],
      ['get', '/api/analytics/kit-sales'],
    ] as const)('%s %s — 403', async (method, url) => {
      await as(user)[method](url).expect(403);
    });

    it('promokod yaratish va narx o‘zgartirish — 403', async () => {
      await as(user).post('/api/admin/promocodes', { code: 'FREE100', type: 'PERCENT', value: 100 }).expect(403);
      await as(user).put('/api/admin/pricing', { items: [{ key: 'club.tshirt', price: 1 }] }).expect(403);
    });

    it('ichki Telegram API mijoz JWT bilan ham, tokensiz ham yopiq', async () => {
      await as(user).post('/api/internal/telegram/balance', { telegramUserId: '1' }).expect(401);
      await api(app).get('/api/internal/telegram/outbox').expect(401);
    });

    it('soxta (imzosi buzilgan) va alg=none token — 401', async () => {
      const [h, p] = user.split('.');
      const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
      const forged = Buffer.from(JSON.stringify({ ...payload, role: 'SUPERADMIN' })).toString('base64url');
      await api(app).get('/api/admin/orders').set(bearer(`${h}.${forged}.${user.split('.')[2]}`)).expect(401);
      const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      await api(app).get('/api/admin/orders').set(bearer(`${none}.${forged}.`)).expect(401);
    });

    it('chiqib ketilgandan keyin eski access token ishlamaydi', async () => {
      const { token } = await register('Chiquvchi');
      await as(token).post('/api/auth/logout').expect(200);
      await as(token).get('/api/auth/me').expect(401);
    });
  });
});
