import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { addDays, todayLocal } from '../src/shop/delivery.service';
import { api, bearer, createApp, login, nextPhone, SUPERADMIN, XSS_PAYLOADS } from './helpers';

/**
 * Mobil ilova oqimi (dizayn bo'yicha): katalog → klub → forma → konstruktor → savat →
 * rasmiylashtirish → to'lov → buyurtma qabul qilindi → kuzatish.
 */
describe('Katalog, savat va buyurtma (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let user: string;
  let other: string;

  const tomorrow = () => addDays(todayLocal(), 1);

  const as = (token: string) => ({
    get: (url: string) => api(app).get(url).set(bearer(token)),
    post: (url: string, body?: object) => api(app).post(url).set(bearer(token)).send(body),
    patch: (url: string, body?: object) => api(app).patch(url).set(bearer(token)).send(body),
    put: (url: string, body?: object) => api(app).put(url).set(bearer(token)).send(body),
    delete: (url: string) => api(app).delete(url).set(bearer(token)),
  });

  async function register(fullName: string) {
    const res = await api(app)
      .post('/api/auth/register')
      .send({ phone: nextPhone(), password: 'secret123', fullName })
      .expect(201);
    return res.body.accessToken as string;
  }

  let laliga: { id: number; slug: string };
  let real: { id: number; kits: { id: number; label: string }[] };
  let homeKit: number;
  let awayKit: number;
  let addressId: number;

  beforeAll(async () => {
    ({ app, prisma } = await createApp());
    await prisma.$executeRawUnsafe(
      'TRUNCATE "Category", "Club", "Kit", "Promocode", "Setting", "AuditLog" RESTART IDENTITY CASCADE',
    );
    admin = (await login(app, SUPERADMIN.phone, SUPERADMIN.password)).accessToken;
    user = await register('Aziz Karimov');
    other = await register('Boshqa Odam');
  });

  afterAll(async () => {
    await app.close();
  });

  // ---------------------------------------------------------------------------
  describe('Admin: kategoriya va unga biriktirilgan klub/formalar', () => {
    it('kategoriya yaratiladi, slug avtomatik', async () => {
      const res = await as(admin).post('/api/admin/categories', { name: 'LaLiga', sortOrder: 1 }).expect(201);
      expect(res.body).toMatchObject({ name: 'LaLiga', slug: 'laliga', isActive: true });
      laliga = res.body;
    });

    it('takroriy nom — 409, XSS — 400, USER — 403', async () => {
      await as(admin).post('/api/admin/categories', { name: 'laliga' }).expect(409);
      await as(admin).post('/api/admin/categories', { name: XSS_PAYLOADS[0] }).expect(400);
      await as(user).post('/api/admin/categories', { name: 'Serie A' }).expect(403);
    });

    it('klub categoryId bilan yaratiladi — league kategoriya nomidan olinadi, narx va o‘lchamlar saqlanadi', async () => {
      const res = await as(admin)
        .post('/api/admin/clubs', {
          name: 'Real Madrid',
          categoryId: laliga.id,
          season: '2026/27',
          code: 'RM',
          markColor: '#ffffff',
          kits: [
            {
              label: 'Uy',
              bgColor: '#ffffff',
              textColor: '#f5a55e',
              colorsLabel: 'Oq / oltin',
              description: 'Dry-fit polyester · DTF bosma',
              sizes: ['S', 'M', 'L', 'XL', '3XL', '8-9'],
            },
            { label: 'Mehmon', bgColor: '#1b1f45', textColor: '#ffffff', colorsLabel: "To'q ko'k / oq" },
            { label: 'Uchinchi', bgColor: '#2b2e7a', textColor: '#f5a55e', shirtPrice: 169000 },
          ],
        })
        .expect(201);
      expect(res.body).toMatchObject({ league: 'LaLiga', categoryId: laliga.id, category: { slug: 'laliga' } });
      expect(res.body.kits).toHaveLength(3);
      // komplekt (futbolka + shortik) bitta narx — shortik alohida 0
      expect(res.body.kits[0]).toMatchObject({ shirtPrice: 159000, shortsPrice: 0, printPrice: 30000 });
      real = res.body;
      homeKit = real.kits[0].id;
      awayKit = real.kits[1].id;
    });

    it("eski panel kabi faqat league yuborilsa kategoriya o'zi yaratiladi", async () => {
      const res = await as(admin)
        .post('/api/admin/clubs', {
          name: 'Liverpool',
          league: 'Premier League',
          season: '2026/27',
          code: 'LI',
          markColor: '#b01e32',
          kits: [{ label: 'Uy', bgColor: '#b01e32', textColor: '#f6d67b' }],
        })
        .expect(201);
      expect(res.body.category).toMatchObject({ name: 'Premier League', slug: 'premier-league' });
    });

    it("noto'g'ri o'lcham va mavjud bo'lmagan kategoriya — 400", async () => {
      const base = { name: 'X', season: '2026/27', code: 'X', markColor: '#000000' };
      await as(admin)
        .post('/api/admin/clubs', { ...base, league: 'Test', kits: [{ label: 'Uy', bgColor: '#fff', textColor: '#000', sizes: ['XXXXL'] }] })
        .expect(400);
      await as(admin)
        .post('/api/admin/clubs', { ...base, categoryId: 9999, kits: [{ label: 'Uy', bgColor: '#fff', textColor: '#000' }] })
        .expect(400);
      await as(admin)
        .post('/api/admin/clubs', { ...base, kits: [{ label: 'Uy', bgColor: '#fff', textColor: '#000' }] })
        .expect(400);
    });

    it('admin klublar ro‘yxatini categoryId bo‘yicha filtrlaydi', async () => {
      const res = await as(admin).get(`/api/admin/clubs?categoryId=${laliga.id}`).expect(200);
      expect(res.body.items.map((c: { name: string }) => c.name)).toEqual(['Real Madrid']);
    });

    it('bitta formaning narxini tahrirlash', async () => {
      const res = await as(admin).patch(`/api/admin/clubs/kits/${awayKit}`, { printPrice: 35000 }).expect(200);
      expect(res.body.printPrice).toBe(35000);
      await as(admin).patch('/api/admin/clubs/kits/99999', { printPrice: 1 }).expect(404);
    });

    it("forma qo'shish (yengsiz + shalvar) va o'chirish; yagona forma o'chirilmaydi", async () => {
      const kit = { label: 'Mashq', bgColor: '#111111', textColor: '#ffffff', sleeve: 'LONG', bottom: 'PANTS' };
      await as(user).post(`/api/admin/clubs/${real.id}/kits`, kit).expect(403);
      await as(admin).post(`/api/admin/clubs/${real.id}/kits`, { ...kit, sleeve: 'TANK' }).expect(400);
      await as(admin).post('/api/admin/clubs/99999/kits', kit).expect(404);
      const res = await as(admin).post(`/api/admin/clubs/${real.id}/kits`, kit).expect(201);
      expect(res.body).toMatchObject({ clubId: real.id, sleeve: 'LONG', bottom: 'PANTS', sortOrder: 3, shirtPrice: 159000 });
      // Mobil ilova: klub sahifasida forma turi va komplekt tarkibi ko'rinadi (qishki forma tanlovi shundan)
      const club = await api(app).get(`/api/catalog/clubs/${real.id}`).expect(200);
      expect(club.body.kits.find((k: { id: number }) => k.id === res.body.id)).toMatchObject({
        sleeve: 'LONG',
        bottom: 'PANTS',
        includes: 'Uzun yengli futbolka + shalvar',
      });
      expect(club.body.kits.find((k: { sleeve: string }) => k.sleeve === 'SHORT')).toMatchObject({ includes: 'Futbolka + shortik' });
      await as(admin).delete(`/api/admin/clubs/kits/${res.body.id}`).expect(200);
      await as(admin).delete(`/api/admin/clubs/kits/${res.body.id}`).expect(404);

      const list = await as(admin).get('/api/admin/clubs?league=Premier League').expect(200);
      await as(admin).delete(`/api/admin/clubs/kits/${list.body.items[0].kits[0].id}`).expect(409);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Katalog (ochiq)', () => {
    it('kategoriyalar tokensiz ochiladi, klublar soni bilan', async () => {
      const res = await api(app).get('/api/catalog/categories').expect(200);
      // Avto-yaratilgan "Premier League" sortOrder=0, LaLiga — 1
      expect(res.body).toEqual([
        expect.objectContaining({ name: 'Premier League', slug: 'premier-league', clubsCount: 1 }),
        expect.objectContaining({ name: 'LaLiga', slug: 'laliga', clubsCount: 1 }),
      ]);
    });

    it('klublar: hammasi, kategoriya id/slug va qidiruv bo‘yicha', async () => {
      const all = await api(app).get('/api/catalog/clubs').expect(200);
      expect(all.body.total).toBe(2);
      expect(all.body.items[0]).toMatchObject({ name: 'Liverpool', kitsCount: 1 });

      const byId = await api(app).get(`/api/catalog/clubs?categoryId=${laliga.id}`).expect(200);
      expect(byId.body.items.map((c: { name: string }) => c.name)).toEqual(['Real Madrid']);

      const bySlug = await api(app).get('/api/catalog/clubs?category=premier-league').expect(200);
      expect(bySlug.body.items.map((c: { name: string }) => c.name)).toEqual(['Liverpool']);

      const search = await api(app).get('/api/catalog/clubs?search=REAL').expect(200);
      expect(search.body.items).toHaveLength(1);
      expect(search.body.items[0]).toMatchObject({ name: 'Real Madrid', code: 'RM', kitsCount: 3, category: { name: 'LaLiga' } });
    });

    it("Forma 360°: admin kit360Id bog'laydi — katalog javoblarida ko'rinadi, null bilan uziladi, takror — 409", async () => {
      await as(admin).patch(`/api/admin/clubs/${real.id}`, { kit360Id: 'xx' }).expect(400);
      await as(admin).patch(`/api/admin/clubs/${real.id}`, { kit360Id: 'rm' }).expect(200);
      expect((await api(app).get(`/api/catalog/clubs/${real.id}`).expect(200)).body.kit360Id).toBe('rm');
      expect((await api(app).get(`/api/catalog/kits/${homeKit}`).expect(200)).body.club.kit360Id).toBe('rm');
      const list = await api(app).get('/api/catalog/clubs?search=REAL').expect(200);
      expect(list.body.items[0].kit360Id).toBe('rm');

      const other = await as(admin)
        .post('/api/admin/clubs', {
          name: 'Real Madrid B',
          categoryId: laliga.id,
          season: '2026/27',
          code: 'RMB',
          markColor: '#ffffff',
          kit360Id: 'rm',
          kits: [{ label: 'Uy', bgColor: '#ffffff', textColor: '#000000', shirtPrice: 1, printPrice: 1, sizes: ['L'] }],
        })
        .expect(409);
      expect(other.body.message).toContain('Forma 360°');

      await as(admin).patch(`/api/admin/clubs/${real.id}`, { kit360Id: null }).expect(200);
      expect((await api(app).get(`/api/catalog/clubs/${real.id}`).expect(200)).body.kit360Id).toBeNull();
      await as(admin).patch(`/api/admin/clubs/${real.id}`, { kit360Id: 'rm' }).expect(200);
    });

    it('klub sahifasi: Uy/Mehmon/Uchinchi formalari to‘plam narxi bilan', async () => {
      const res = await api(app).get(`/api/catalog/clubs/${real.id}`).expect(200);
      expect(res.body.kits.map((k: { title: string }) => k.title)).toEqual(['Uy formasi', 'Mehmon formasi', 'Uchinchi formasi']);
      expect(res.body.kits[0]).toMatchObject({ price: 189000, colorsLabel: 'Oq / oltin', includes: 'Futbolka + shortik' });
      expect(res.body.kits[1].price).toBe(194000);
      expect(res.body.kits[2].price).toBe(199000);
    });

    it("forma tafsiloti: narx tarkibi, o'lchamlar (XXL tugagan), boshqa formalar", async () => {
      const res = await api(app).get(`/api/catalog/kits/${homeKit}`).expect(200);
      expect(res.body.priceBreakdown).toEqual({ shirt: 159000, print: 30000 });
      expect(res.body.club).toMatchObject({ name: 'Real Madrid', season: '2026/27' });
      expect(res.body.siblings.map((k: { label: string }) => k.label)).toEqual(['Uy', 'Mehmon', 'Uchinchi']);
      expect(res.body.sizes).toEqual(
        expect.arrayContaining([
          { size: 'L', available: true, soldOut: false, price: 159000 },
          { size: 'XXL', available: false, soldOut: false, price: 159000 },
          { size: '8-9', available: true, soldOut: false, price: 159000 },
        ]),
      );
      expect(res.body.soldOut).toBe(false);
    });

    it("omborda qoldig'i 0 bo'lgan o'lcham — soldOut, savatga qo'shilmaydi; qoldiq kiritilsa — yana sotuvda", async () => {
      await prisma.inventoryItem.create({ data: { productType: 'TSHIRT', kitId: homeKit, size: 'L', qty: 0 } });
      try {
        const res = await api(app).get(`/api/catalog/kits/${homeKit}`).expect(200);
        expect(res.body.sizes.find((s: { size: string }) => s.size === 'L')).toMatchObject({ available: true, soldOut: true });
        expect(res.body.sizes.find((s: { size: string }) => s.size === 'M')).toMatchObject({ soldOut: false });
        const added = await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'L', shortsSize: 'L' }).expect(400);
        expect(added.body.message).toContain("L o'lchami tugagan");
      } finally {
        await prisma.inventoryItem.deleteMany({ where: { kitId: homeKit, size: 'L' } });
      }
      const res = await api(app).get(`/api/catalog/kits/${homeKit}`).expect(200);
      expect(res.body.sizes.find((s: { size: string }) => s.size === 'L')).toMatchObject({ soldOut: false });
    });

    it("savatdagi shu o'lchamning barcha qatorlari (turli ism bilan ham) qoldiqdan oshmaydi", async () => {
      await as(user).delete('/api/cart').expect(200);
      await prisma.inventoryItem.create({ data: { productType: 'TSHIRT', kitId: homeKit, size: 'L', qty: 2 } });
      try {
        const base = { kitId: homeKit, shirtSize: 'L', shortsSize: 'L' };
        await as(user).post('/api/cart/items', { ...base, quantity: 3 }).expect(400);
        const first = await as(user).post('/api/cart/items', { ...base, printName: 'ALI', quantity: 2 }).expect(201);
        const other = await as(user).post('/api/cart/items', { ...base, printName: 'VALI' }).expect(400);
        expect(other.body.message).toContain("faqat 2 ta qoldi");
        const id = first.body.items[0].id;
        await as(user).patch(`/api/cart/items/${id}`, { quantity: 3 }).expect(400);
        await as(user).patch(`/api/cart/items/${id}`, { quantity: 1 }).expect(200);
        await as(user).post('/api/cart/items', { ...base, printName: 'VALI' }).expect(201);
        // Qoldiq keyin kamaysa: har qator alohida (1 ≤ 1) emas, jami (2 > 1) — savat ogohlantiradi
        await prisma.inventoryItem.updateMany({ where: { kitId: homeKit, size: 'L' }, data: { qty: 1 } });
        const cart = await as(user).get('/api/cart').expect(200);
        expect(cart.body.items.every((i: { available: boolean }) => !i.available)).toBe(true);
      } finally {
        await as(user).delete('/api/cart').expect(200);
        await prisma.inventoryItem.deleteMany({ where: { kitId: homeKit, size: 'L' } });
      }
    });

    it("nofaol forma va klub ko'rinmaydi", async () => {
      await as(admin).patch(`/api/admin/clubs/kits/${real.kits[2].id}`, { isActive: false }).expect(200);
      await api(app).get(`/api/catalog/kits/${real.kits[2].id}`).expect(404);
      const club = await api(app).get(`/api/catalog/clubs/${real.id}`).expect(200);
      expect(club.body.kits).toHaveLength(2);

      const liverpool = await prisma.club.findFirstOrThrow({ where: { name: 'Liverpool' } });
      await as(admin).patch(`/api/admin/clubs/${liverpool.id}`, { isActive: false }).expect(200);
      await api(app).get(`/api/catalog/clubs/${liverpool.id}`).expect(404);
      const list = await api(app).get('/api/catalog/clubs').expect(200);
      expect(list.body.total).toBe(1);
      await as(admin).patch(`/api/admin/clubs/${liverpool.id}`, { isActive: true }).expect(200);
    });

    it("noto'g'ri id va query — 400", async () => {
      await api(app).get('/api/catalog/clubs/abc').expect(400);
      await api(app).get('/api/catalog/clubs?category=Bad%20Slug').expect(400);
      await api(app).get('/api/catalog/clubs?limit=1000').expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Sevimli klublar', () => {
    it('qo‘shish (idempotent), ro‘yxat, olib tashlash', async () => {
      await as(user).put(`/api/catalog/clubs/${real.id}/favorite`).expect(200);
      await as(user).put(`/api/catalog/clubs/${real.id}/favorite`).expect(200);
      const list = await as(user).get('/api/catalog/favorites').expect(200);
      expect(list.body).toEqual([expect.objectContaining({ id: real.id, name: 'Real Madrid' })]);

      const others = await as(other).get('/api/catalog/favorites').expect(200);
      expect(others.body).toEqual([]);

      await as(user).delete(`/api/catalog/clubs/${real.id}/favorite`).expect(200);
      expect((await as(user).get('/api/catalog/favorites')).body).toEqual([]);
    });

    it('tokensiz 401, admin 403, mavjud bo‘lmagan klub 404', async () => {
      await api(app).put(`/api/catalog/clubs/${real.id}/favorite`).expect(401);
      await as(admin).put(`/api/catalog/clubs/${real.id}/favorite`).expect(403);
      await as(user).put('/api/catalog/clubs/99999/favorite').expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Savat', () => {
    it("bo'sh savat", async () => {
      const res = await as(user).get('/api/cart').expect(200);
      expect(res.body).toMatchObject({ items: [], count: 0, summary: { subtotal: 0, delivery: 0, total: 0 } });
    });

    it('tokensiz 401, admin 403', async () => {
      await api(app).get('/api/cart').expect(401);
      await as(admin).get('/api/cart').expect(403);
    });

    it('konstruktordan qo‘shish: AZIZ · 10 · L / L = 189 000', async () => {
      const res = await as(user)
        .post('/api/cart/items', { kitId: homeKit, printName: 'aziz', printNumber: '10', shirtSize: 'l', shortsSize: 'L', numberOnShorts: true })
        .expect(201);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        title: 'Real Madrid · Uy formasi',
        subtitle: 'AZIZ · 10 · L / L',
        printName: 'AZIZ',
        unitPrice: 189000,
        totalPrice: 189000,
        quantity: 1,
        available: true,
      });
      expect(res.body.summary).toEqual({ subtotal: 189000, discount: 0, delivery: 15000, total: 204000 });
    });

    it('aynan shu forma qayta qo‘shilsa soni oshadi', async () => {
      const res = await as(user)
        .post('/api/cart/items', { kitId: homeKit, printName: 'AZIZ', printNumber: '10', shirtSize: 'L', shortsSize: 'L', numberOnShorts: true })
        .expect(201);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0].quantity).toBe(2);
      expect(res.body.count).toBe(2);
    });

    it("shortik o'lchami berilmasa futbolka o'lchami olinadi; ismsiz — bosma narxisiz", async () => {
      const res = await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'M' }).expect(201);
      const line = res.body.items[1];
      expect(line).toMatchObject({ shortsSize: 'M', unitPrice: 159000, subtitle: 'M / M' });
    });

    it("tugagan o'lcham, noto'g'ri raqam, XSS, nofaol forma — rad etiladi", async () => {
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'XXL' }).expect(400);
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'L', printNumber: '100' }).expect(400);
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'L', quantity: 21 }).expect(400);
      for (const payload of XSS_PAYLOADS.slice(0, 4)) {
        await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'L', printName: payload }).expect(400);
      }
      await as(user).post('/api/cart/items', { kitId: real.kits[2].id, shirtSize: 'L' }).expect(404);
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'L', price: 1 }).expect(400);
    });

    it('qatorni o‘zgartirish: soni −/+, shortiksiz', async () => {
      const cart = await as(user).get('/api/cart').expect(200);
      const id = cart.body.items[1].id;

      const res = await as(user).patch(`/api/cart/items/${id}`, { quantity: 3, withShorts: false }).expect(200);
      expect(res.body.items[1]).toMatchObject({ quantity: 3, withShorts: false, shortsSize: null, unitPrice: 159000 });

      await as(user).patch(`/api/cart/items/${id}`, { quantity: 0 }).expect(400);
      await as(other).patch(`/api/cart/items/${id}`, { quantity: 1 }).expect(404);
      await as(other).delete(`/api/cart/items/${id}`).expect(404);

      const removed = await as(user).delete(`/api/cart/items/${id}`).expect(200);
      expect(removed.body.items).toHaveLength(1);
    });

    it("admin formani tahrirlasa savatdagi qator saqlanadi (forma id o'zgarmaydi)", async () => {
      const club = await as(admin).get(`/api/admin/clubs?categoryId=${laliga.id}`).expect(200);
      const kits = club.body.items[0].kits.map((k: Record<string, unknown>) => ({
        id: k.id,
        label: k.label,
        bgColor: k.bgColor,
        textColor: k.textColor,
      }));
      kits[0].colorsLabel = 'Oq / tilla';
      await as(admin).patch(`/api/admin/clubs/${real.id}`, { kits }).expect(200);

      const cart = await as(user).get('/api/cart').expect(200);
      expect(cart.body.items).toHaveLength(1);
      expect(cart.body.items[0].kitId).toBe(homeKit);

      const kit = await api(app).get(`/api/catalog/kits/${homeKit}`).expect(200);
      expect(kit.body.colorsLabel).toBe('Oq / tilla');
    });

    it('boshqa klubning formasini id bilan yuborib bo‘lmaydi', async () => {
      const liverpool = await prisma.club.findFirstOrThrow({ where: { name: 'Liverpool' }, include: { kits: true } });
      await as(admin)
        .patch(`/api/admin/clubs/${real.id}`, {
          kits: [{ id: liverpool.kits[0].id, label: 'Uy', bgColor: '#fff', textColor: '#000' }],
        })
        .expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Promokod', () => {
    beforeAll(async () => {
      await as(admin).post('/api/admin/promocodes', { code: 'FORMO10', type: 'PERCENT', value: 10 }).expect(201);
      await as(admin).post('/api/admin/promocodes', { code: 'BIG', type: 'FIXED', value: 50000, minSum: 1000000 }).expect(201);
      await as(admin).post('/api/admin/promocodes', { code: 'FREESHIP', type: 'FREE_SHIPPING' }).expect(201);
    });

    it('"Qo‘llash": 378 000 dan 10% = 37 800', async () => {
      const res = await as(user).post('/api/cart/promocode', { code: 'formo10' }).expect(200);
      expect(res.body.promocode).toMatchObject({ code: 'FORMO10', type: 'PERCENT', value: 10 });
      expect(res.body.summary).toEqual({ subtotal: 378000, discount: 37800, delivery: 15000, total: 355200 });

      const viaQuery = await as(user).get('/api/cart?promocode=FORMO10').expect(200);
      expect(viaQuery.body.summary.total).toBe(355200);
    });

    it('bepul yetkazish', async () => {
      const res = await as(user).get('/api/cart?promocode=FREESHIP').expect(200);
      expect(res.body.summary).toMatchObject({ delivery: 0, discount: 0, total: 378000 });
    });

    it("yo'q, minimal summaga yetmagan va o'chirilgan promokod — 400", async () => {
      await as(user).post('/api/cart/promocode', { code: 'NOPE1' }).expect(400);
      const big = await as(user).post('/api/cart/promocode', { code: 'BIG' }).expect(400);
      expect(big.body.message).toBe("Promokod 1 000 000 so'mdan yuqori buyurtmalar uchun");
      const promo = await prisma.promocode.findUniqueOrThrow({ where: { code: 'FREESHIP' } });
      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { isActive: false }).expect(200);
      await as(user).get('/api/cart?promocode=FREESHIP').expect(400);
    });

    it("muddat: tugash kuni oxirigacha amal qiladi, tugagani — 400, null bilan muddat olib tashlanadi", async () => {
      const promo = await prisma.promocode.findUniqueOrThrow({ where: { code: 'FORMO10' } });
      const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { endsAt: `${tomorrow}T23:59:59+05:00` }).expect(200);
      await as(user).get('/api/cart?promocode=FORMO10').expect(200);

      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { endsAt: '2020-01-01T23:59:59+05:00' }).expect(200);
      const expired = await as(user).get('/api/cart?promocode=FORMO10').expect(400);
      expect(expired.body.message).toBe('Promokod muddati tugagan');

      const cleared = await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { endsAt: null, minSum: null }).expect(200);
      expect(cleared.body).toMatchObject({ endsAt: null, minSum: null });
      await as(user).get('/api/cart?promocode=FORMO10').expect(200);
    });

    it('tahrirlashda sana null — olib tashlanadi (doimiy promokod); undefined — o‘zgarmaydi', async () => {
      const promo = await prisma.promocode.findUniqueOrThrow({ where: { code: 'FREESHIP' } });
      const ends = new Date(Date.now() + 86_400_000).toISOString();
      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { endsAt: ends }).expect(200);
      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { minSum: null }).expect(200);
      expect((await prisma.promocode.findUniqueOrThrow({ where: { id: promo.id } })).endsAt?.toISOString()).toBe(ends);
      await as(admin).patch(`/api/admin/promocodes/${promo.id}`, { endsAt: null }).expect(200);
      expect((await prisma.promocode.findUniqueOrThrow({ where: { id: promo.id } })).endsAt).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('Manzillar', () => {
    it('birinchi manzil avtomatik asosiy', async () => {
      const res = await as(user)
        .post('/api/addresses', { label: 'Uy', address: 'Yunusobod, Amir Temur 108', apartment: '45-xonadon', latitude: 41.31, longitude: 69.28 })
        .expect(201);
      expect(res.body.isDefault).toBe(true);
      addressId = res.body.id;
    });

    it('yangi asosiy manzil eskisini almashtiradi; o‘chirilsa boshqasi asosiy bo‘ladi', async () => {
      const work = await as(user)
        .post('/api/addresses', { label: 'Ish', address: 'Chilonzor, Bunyodkor 1', isDefault: true })
        .expect(201);
      let list = await as(user).get('/api/addresses').expect(200);
      expect(list.body.map((a: { label: string; isDefault: boolean }) => [a.label, a.isDefault])).toEqual([
        ['Ish', true],
        ['Uy', false],
      ]);

      await as(user).delete(`/api/addresses/${work.body.id}`).expect(200);
      list = await as(user).get('/api/addresses').expect(200);
      expect(list.body).toEqual([expect.objectContaining({ id: addressId, isDefault: true })]);
    });

    it('boshqa foydalanuvchining manzili 404; XSS 400', async () => {
      await as(other).patch(`/api/addresses/${addressId}`, { label: 'X' }).expect(404);
      await as(other).delete(`/api/addresses/${addressId}`).expect(404);
      await as(user).post('/api/addresses', { label: 'Uy', address: XSS_PAYLOADS[1] }).expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Rasmiylashtirish va to‘lov', () => {
    let orderId: number;

    it('yetkazish vaqtlari: ertadan boshlab, narx bilan', async () => {
      const res = await as(user).get('/api/checkout/delivery-slots').expect(200);
      expect(res.body.fee).toBe(15000);
      expect(res.body.days).toHaveLength(3);
      expect(res.body.days[0]).toMatchObject({ date: tomorrow(), dayLabel: 'Ertaga' });
      expect(res.body.days[0].slots[0]).toMatchObject({ slot: '10:00-14:00', remaining: 50, available: true });
    });

    const checkoutBody = (overrides = {}) => ({
      addressId,
      deliveryDate: tomorrow(),
      deliverySlot: '10:00-14:00',
      paymentMethod: 'CARD',
      promocode: 'FORMO10',
      comment: 'Domofon ishlamaydi',
      ...overrides,
    });

    // Yangi buyurtmalar faqat karta yoki naqd. Ilova yangilanishidan oldin Click/Payme bilan berilgan buyurtmalar esa
    // hamon to'lov kutadi (PENDING_PAYMENT): to'lanadi, usuli almashtiriladi, muddati o'tsa bekor bo'ladi
    const asLegacyOnline = (id: number, paymentMethod: 'CLICK' | 'PAYME' = 'CLICK', expiresAt = new Date(Date.now() + 30 * 60_000)) =>
      prisma.order.update({ where: { id }, data: { status: 'PENDING_PAYMENT', paymentMethod, paymentExpiresAt: expiresAt } });

    it("noto'g'ri sana, slot, manzil — rad etiladi; savat o'zgarmaydi", async () => {
      await as(user).post('/api/orders/checkout', checkoutBody({ deliveryDate: todayLocal() })).expect(400);
      await as(user).post('/api/orders/checkout', checkoutBody({ deliveryDate: addDays(todayLocal(), 30) })).expect(400);
      await as(user).post('/api/orders/checkout', checkoutBody({ deliverySlot: '07:00-08:00' })).expect(400);
      await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'BITCOIN' })).expect(400);
      await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CLICK' })).expect(400);
      await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'PAYME' })).expect(400);
      await as(other).post('/api/orders/checkout', checkoutBody()).expect(404);
      await as(user).post('/api/orders/checkout', checkoutBody({ promocode: 'BIG' })).expect(400);
      const cart = await as(user).get('/api/cart').expect(200);
      expect(cart.body.items).toHaveLength(1);
    });

    it('bo‘sh savat bilan buyurtma — 400', async () => {
      const addr = await as(other).post('/api/addresses', { label: 'Uy', address: 'Sergeli 5, 12-uy', latitude: 41.2234, longitude: 69.2219 }).expect(201);
      await as(other).post('/api/orders/checkout', checkoutBody({ addressId: addr.body.id })).expect(400);
    });

    it('karta bilan buyurtma: darhol admin navbatiga, narx serverda hisoblanadi, savat tozalanadi', async () => {
      const res = await as(user).post('/api/orders/checkout', checkoutBody()).expect(201);
      orderId = res.body.id;
      expect(res.body.code).toBe(`FRM-${String(orderId).padStart(6, '0')}`);
      expect(res.body).toMatchObject({
        status: 'NEW',
        paymentMethod: 'CARD',
        paymentStatus: 'PENDING',
        summary: { subtotal: 378000, discount: 37800, delivery: 15000, total: 355200 },
        promocode: 'FORMO10',
        itemsCount: 2,
        delivery: { date: tomorrow(), slot: '10:00-14:00', label: 'ertaga, 10:00-14:00', address: 'Yunusobod, Amir Temur 108, 45-xonadon' },
        comment: 'Domofon ishlamaydi',
        payment: { method: 'CARD', amount: 355200, required: false, expiresAt: null, demo: false },
      });
      expect(res.body.items).toEqual([
        expect.objectContaining({ clubName: 'Real Madrid', kitLabel: 'Uy', printName: 'AZIZ', quantity: 2, unitPrice: 189000, totalPrice: 378000 }),
      ]);

      expect((await as(user).get('/api/cart').expect(200)).body.items).toEqual([]);
      expect((await prisma.promocode.findUniqueOrThrow({ where: { code: 'FORMO10' } })).usedCount).toBe(1);
    });

    it('eski Click buyurtmasi to‘lov kutadi: 30 daqiqalik muddat, demo tasdiqlash', async () => {
      await asLegacyOnline(orderId);
      const res = await as(user).get(`/api/orders/${orderId}`).expect(200);
      expect(res.body).toMatchObject({ status: 'PENDING_PAYMENT', payment: { method: 'CLICK', amount: 355200, required: true, demo: true } });
      const expiresIn = new Date(res.body.payment.expiresAt).getTime() - Date.now();
      expect(expiresIn).toBeGreaterThan(29 * 60 * 1000);
      expect(expiresIn).toBeLessThanOrEqual(30 * 60 * 1000);
    });

    it('buyurtmalarim va faol buyurtma', async () => {
      const list = await as(user).get('/api/orders').expect(200);
      expect(list.body.total).toBe(1);
      const active = await as(user).get('/api/orders/active').expect(200);
      expect(active.body.order).toMatchObject({ id: orderId, statusLabel: "To'lov kutilmoqda" });
      expect((await as(other).get('/api/orders/active').expect(200)).body.order).toBeNull();
    });

    it("begona buyurtma ko'rinmaydi va boshqarilmaydi", async () => {
      await as(other).get(`/api/orders/${orderId}`).expect(404);
      await as(other).post(`/api/orders/${orderId}/payment/confirm`).expect(404);
      await as(other).post(`/api/orders/${orderId}/cancel`).expect(404);
    });

    it('"To‘lovni tasdiqlash (demo)" → operatorga tushadi (NEW), kuzatish', async () => {
      const res = await as(user).post(`/api/orders/${orderId}/payment/confirm`).expect(200);
      expect(res.body).toMatchObject({ status: 'NEW', paymentStatus: 'PAID', payment: { required: false }, canCancel: true });
      expect(res.body.timeline[0]).toMatchObject({ status: 'NEW', done: true, current: true });
      expect(res.body.timeline[0].at).toBeTruthy();
      expect(res.body.timeline[1]).toMatchObject({ status: 'SENT_TO_WORKSHOP', done: false, at: null });

      await as(user).post(`/api/orders/${orderId}/payment/confirm`).expect(409);
      await as(user).patch(`/api/orders/${orderId}/payment-method`, { paymentMethod: 'CASH' }).expect(409);
    });

    it('admin panel buyurtmani mahsulot qatorlari bilan ko‘radi', async () => {
      const res = await as(admin).get('/api/admin/orders').expect(200);
      const order = res.body.items.find((o: { id: number }) => o.id === orderId);
      expect(order).toMatchObject({ customerName: 'Aziz Karimov', totalSum: 355200, club: { name: 'Real Madrid' }, quantity: 2 });
      expect(order.items).toHaveLength(1);
    });

    it("to'langan buyurtma bekor qilinsa pul qaytariladi va promokod bo'shaydi", async () => {
      const res = await as(user).post(`/api/orders/${orderId}/cancel`).expect(200);
      expect(res.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'REFUNDED', canCancel: false });
      expect((await prisma.promocode.findUniqueOrThrow({ where: { code: 'FORMO10' } })).usedCount).toBe(0);
      await as(user).post(`/api/orders/${orderId}/cancel`).expect(409);
    });

    it('naqd faqat Toshkent shahri ichida: shahardan tashqari manzilga — 400', async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const far = await as(user)
        .post('/api/addresses', { label: 'Dacha', address: 'Chirchiq, Amir Temur 5', latitude: 41.4689, longitude: 69.5822 })
        .expect(201);
      const res = await as(user)
        .post('/api/orders/checkout', checkoutBody({ addressId: far.body.id, paymentMethod: 'CASH', promocode: undefined }))
        .expect(400);
      expect(res.body.message).toMatch(/Toshkent shahri/);
      await as(user).delete(`/api/addresses/${far.body.id}`).expect(200);
    });

    it('bosishga berilgan buyurtmani bekor qilib bo‘lmaydi', async () => {
      const res = await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(201);
      expect(res.body).toMatchObject({ status: 'NEW', paymentMethod: 'CASH', paymentStatus: 'PENDING', payment: { required: false } });
      expect(res.body.summary).toEqual({ subtotal: 159000, discount: 0, delivery: 15000, total: 174000 });

      // Sexsiz bosish bosqichiga o'tkazib bo'lmaydi — avval sexga yuboriladi
      await as(admin).patch(`/api/admin/orders/${res.body.id}/status`, { status: 'PRINTING' }).expect(400);
      const workshop = await as(admin)
        .post('/api/admin/workshops', { phone: '+998901112299', password: 'tailor123', fullName: 'Sex rahbari', workshopName: 'Sex-shop' })
        .expect(201);
      await as(admin).post(`/api/admin/orders/${res.body.id}/assign`, { workshopId: workshop.body.id }).expect(200);
      await as(admin).patch(`/api/admin/orders/${res.body.id}/status`, { status: 'PRINTING' }).expect(200);
      const order = await as(user).get(`/api/orders/${res.body.id}`).expect(200);
      expect(order.body).toMatchObject({ statusLabel: 'Buyurtma jarayonda', canCancel: false });
      // yuborildi → qabul qilindi → jarayonda (PRINTING mijozga "jarayonda")
      expect(order.body.timeline.filter((s: { done: boolean }) => s.done)).toHaveLength(3);
      await as(user).post(`/api/orders/${res.body.id}/cancel`).expect(409);
    });

    it('bekor qilish muddati (cancelWindowHours) o‘tgan buyurtmani mijoz bekor qila olmaydi', async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const res = await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(201);
      expect(res.body.canCancel).toBe(true);
      // Standart muddat — 2 soat; buyurtma 3 soat oldin berilgan
      await prisma.order.update({ where: { id: res.body.id }, data: { createdAt: new Date(Date.now() - 3 * 3_600_000) } });
      expect((await as(user).get(`/api/orders/${res.body.id}`).expect(200)).body.canCancel).toBe(false);
      const denied = await as(user).post(`/api/orders/${res.body.id}/cancel`).expect(409);
      expect(denied.body.message).toMatch(/2 soat ichida/);
      // Operator baribir bekor qila oladi
      await as(admin).patch(`/api/admin/orders/${res.body.id}/status`, { status: 'CANCELLED' }).expect(200);
    });

    it("\"Boshqa usulni tanlash\": eski Payme buyurtmasi → Naqd darhol operatorga tushadi", async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const res = await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(201);
      await asLegacyOnline(res.body.id, 'PAYME');
      const changed = await as(user).patch(`/api/orders/${res.body.id}/payment-method`, { paymentMethod: 'CASH' }).expect(200);
      expect(changed.body).toMatchObject({ status: 'NEW', paymentMethod: 'CASH', paymentExpiresAt: null });
    });

    it("\"Boshqa usulni tanlash\": shahardan tashqari (pochta) eski Click buyurtmasi Naqdga o'tmaydi", async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const far = await as(user)
        .post('/api/addresses', { label: 'Dacha', address: 'Chirchiq, Amir Temur 5', latitude: 41.4689, longitude: 69.5822 })
        .expect(201);
      const res = await as(user)
        .post('/api/orders/checkout', checkoutBody({ addressId: far.body.id, paymentMethod: 'CARD', promocode: undefined }))
        .expect(201);
      await asLegacyOnline(res.body.id);
      const denied = await as(user).patch(`/api/orders/${res.body.id}/payment-method`, { paymentMethod: 'CASH' }).expect(400);
      expect(denied.body.message).toMatch(/Toshkent shahri/);
      const order = await as(user).get(`/api/orders/${res.body.id}`).expect(200);
      expect(order.body).toMatchObject({ status: 'PENDING_PAYMENT', paymentMethod: 'CLICK' });
      await as(user).post(`/api/orders/${res.body.id}/cancel`).expect(200);
    });

    it("kartadan to'lov: istalgan hududga; admin to'landi qilmaguncha sexga ketmaydi, keyin navbatdan chiqadi", async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const far = await as(user)
        .post('/api/addresses', { label: 'Dacha', address: 'Chirchiq, Amir Temur 5', latitude: 41.4689, longitude: 69.5822 })
        .expect(201);
      // Naqd shahardan tashqariga mumkin emas, karta — mumkin
      const res = await as(user)
        .post('/api/orders/checkout', checkoutBody({ addressId: far.body.id, paymentMethod: 'CARD', promocode: undefined }))
        .expect(201);
      expect(res.body).toMatchObject({ status: 'NEW', paymentMethod: 'CARD', paymentStatus: 'PENDING', payment: { required: false } });
      const id = res.body.id;

      // Oddiy Buyurtmalar ro'yxatida yo'q, "Kartadan to'lovchilar"da bor
      const regular = await as(admin).get('/api/admin/orders?status=NEW&limit=100').expect(200);
      expect(regular.body.items.map((o: { id: number }) => o.id)).not.toContain(id);
      expect(regular.body.cardQueue).toBeGreaterThanOrEqual(1);
      const queue = await as(admin).get('/api/admin/orders?paymentMethod=CARD&status=NEW').expect(200);
      expect(queue.body.items.map((o: { id: number }) => o.id)).toContain(id);

      // Pul tushmaguncha sexga yuborib / ishlab chiqarishga o'tkazib bo'lmaydi
      const workshop = await as(admin)
        .post('/api/admin/workshops', { phone: '+998901112298', password: 'tailor123', fullName: 'Karta sexi', workshopName: 'Sex-karta' })
        .expect(201);
      const denied = await as(admin).post(`/api/admin/orders/${id}/assign`, { workshopId: workshop.body.id }).expect(409);
      expect(denied.body.message).toMatch(/To'landi/);
      await as(admin).patch(`/api/admin/orders/${id}/status`, { status: 'SENT_TO_WORKSHOP', workshopId: workshop.body.id }).expect(409);

      // Admin to'landi qiladi (takroriy bosish xato bermaydi), keyin sexga yuboradi
      const paid = await as(admin).post(`/api/admin/orders/${id}/card-paid`).expect(200);
      expect(paid.body).toMatchObject({ status: 'NEW', paymentStatus: 'PAID' });
      expect(paid.body.paidAt).toBeTruthy();
      await as(admin).post(`/api/admin/orders/${id}/card-paid`).expect(200);
      await as(admin).post(`/api/admin/orders/${id}/assign`, { workshopId: workshop.body.id }).expect(200);

      const after = await as(admin).get('/api/admin/orders?paymentMethod=CARD&status=NEW').expect(200);
      expect(after.body.items.map((o: { id: number }) => o.id)).not.toContain(id);
      const sent = await as(admin).get('/api/admin/orders?status=SENT_TO_WORKSHOP&limit=100').expect(200);
      expect(sent.body.items.map((o: { id: number }) => o.id)).toContain(id);
      expect((await as(user).get(`/api/orders/${id}`).expect(200)).body.paymentStatus).toBe('PAID');
      await as(user).delete(`/api/addresses/${far.body.id}`).expect(200);
    });

    it("to'landi faqat kartadan to'lov buyurtmasiga; eski Click buyurtmasi → Karta darhol adminga tushadi", async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      const res = await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(201);
      await as(admin).post(`/api/admin/orders/${res.body.id}/card-paid`).expect(409);
      await asLegacyOnline(res.body.id);
      await as(admin).post(`/api/admin/orders/${res.body.id}/card-paid`).expect(409);
      const changed = await as(user).patch(`/api/orders/${res.body.id}/payment-method`, { paymentMethod: 'CARD' }).expect(200);
      expect(changed.body).toMatchObject({ status: 'NEW', paymentMethod: 'CARD', paymentStatus: 'PENDING', paymentExpiresAt: null });
      await as(user).post(`/api/orders/${res.body.id}/cancel`).expect(200);
    });

    it("karta: to'lanmaganlar limiti, 24 soatda avtomatik bekor, daromadga faqat to'langani, to'langanini mijoz bekor qila olmaydi", async () => {
      const buyer = await register('Karta Mijoz');
      // Viloyat (pochta) manzili — Toshkent kuryer slotlarini band qilmaydi
      const far = await as(buyer)
        .post('/api/addresses', { label: 'Uy', address: 'Chirchiq, Amir Temur 5', latitude: 41.4689, longitude: 69.5822 })
        .expect(201);
      const body = { addressId: far.body.id, paymentMethod: 'CARD' };
      const placeCard = async (status = 201) => {
        await as(buyer).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
        return (await as(buyer).post('/api/orders/checkout', body).expect(status)).body;
      };

      // 1) Bir vaqtda 3 tadan ortiq to'lanmagan buyurtma (zaxira/promokod band qilib turish) — 429
      const orders = [await placeCard(), await placeCard(), await placeCard()];
      const tooMany = await placeCard(429);
      expect(tooMany.message).toMatch(/To'lanmagan buyurtmalaringiz ko'p/);

      // 2) Daromad: to'lanmagan karta buyurtmasi kirmaydi, "To'landi"dan keyin kiradi
      const cardStats = async () => (await as(admin).get('/api/admin/finance?days=1').expect(200)).body;
      const before = await cardStats();
      await as(admin).post(`/api/admin/orders/${orders[0].id}/card-paid`).expect(200);
      const after = await cardStats();
      expect((after.byMethod.CARD?.count ?? 0) - (before.byMethod.CARD?.count ?? 0)).toBe(1);
      expect(after.revenue - before.revenue).toBe(orders[0].summary.total);

      // 3) To'langan karta buyurtmasini mijoz o'zi bekor qila olmaydi (pul admin kartasida — qaytarish qo'lda)
      expect((await as(buyer).get(`/api/orders/${orders[0].id}`).expect(200)).body.canCancel).toBe(false);
      const denied = await as(buyer).post(`/api/orders/${orders[0].id}/cancel`).expect(409);
      expect(denied.body.message).toMatch(/administratsiyaga/);

      // 4) 24 soatda to'lanmagan karta buyurtmasi avtomatik bekor bo'ladi; keyin "To'landi" qilib bo'lmaydi
      await prisma.order.update({ where: { id: orders[1].id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
      const expired = await as(buyer).get(`/api/orders/${orders[1].id}`).expect(200);
      expect(expired.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'FAILED' });
      await as(admin).post(`/api/admin/orders/${orders[1].id}/card-paid`).expect(409);
      // To'langan buyurtma muddat o'tsa ham bekor bo'lmaydi
      await prisma.order.update({ where: { id: orders[0].id }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
      expect((await as(buyer).get(`/api/orders/${orders[0].id}`).expect(200)).body.status).toBe('NEW');
      // Limit bo'shadi — yana buyurtma berish mumkin
      const next = await placeCard();

      // 5) Oddiy Buyurtmalar sahifasida qidiruv navbatdagi karta buyurtmasini ham topadi
      const found = await as(admin).get(`/api/admin/orders?search=${orders[2].code}`).expect(200);
      expect(found.body.items.map((o: { id: number }) => o.id)).toContain(orders[2].id);
      const awaiting = await as(admin).get('/api/admin/orders?status=NEW&limit=1').expect(200);
      expect(awaiting.body.cardAwaiting).toBeGreaterThanOrEqual(2);

      for (const o of [orders[0], orders[2], next]) {
        await as(admin).patch(`/api/admin/orders/${o.id}/status`, { status: 'CANCELLED' }).expect(200);
      }
    });

    it('30 daqiqada to‘lanmagan eski Click buyurtmasi avtomatik bekor bo‘ladi', async () => {
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'M' }).expect(201);
      const res = await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH' })).expect(201);
      expect((await prisma.promocode.findUniqueOrThrow({ where: { code: 'FORMO10' } })).usedCount).toBe(1);
      await asLegacyOnline(res.body.id, 'CLICK', new Date(Date.now() - 1000));

      const order = await as(user).get(`/api/orders/${res.body.id}`).expect(200);
      expect(order.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'FAILED' });
      expect((await prisma.promocode.findUniqueOrThrow({ where: { code: 'FORMO10' } })).usedCount).toBe(0);
      await as(user).post(`/api/orders/${res.body.id}/payment/confirm`).expect(409);
    });

    it("slot to'lsa — 409, slotlar ro'yxatida band ko'rinadi", async () => {
      await as(admin)
        .put('/api/admin/settings/delivery.slots', { value: [{ start: '10:00', end: '14:00', cap: 3, on: true }] })
        .expect(200);
      // Ertaga 10:00-14:00 da allaqachon 2 ta faol buyurtma bor (bosilmoqda + naqd)
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'S' }).expect(201);
      await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(201);

      const slots = await as(user).get('/api/checkout/delivery-slots?days=1').expect(200);
      expect(slots.body.days[0].slots).toEqual([expect.objectContaining({ slot: '10:00-14:00', remaining: 0, available: false })]);

      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'S' }).expect(201);
      await as(user).post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined })).expect(409);
      await as(user)
        .post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined, deliveryDate: addDays(todayLocal(), 2) }))
        .expect(201);
    });

    it('yetkazish narxi sozlamadan olinadi', async () => {
      await as(admin).put('/api/admin/settings/delivery.fee', { value: 20000 }).expect(200);
      await as(user).post('/api/cart/items', { kitId: homeKit, shirtSize: 'S' }).expect(201);
      const cart = await as(user).get('/api/cart').expect(200);
      expect(cart.body.summary.delivery).toBe(20000);
    });

    it('savatdagi forma sotuvdan olinsa buyurtma berilmaydi', async () => {
      await as(admin).patch(`/api/admin/clubs/kits/${homeKit}`, { isActive: false }).expect(200);
      const cart = await as(user).get('/api/cart').expect(200);
      expect(cart.body.items[0]).toMatchObject({ available: false, problem: 'Forma sotuvda emas' });
      expect(cart.body.summary.subtotal).toBe(0);
      const res = await as(user)
        .post('/api/orders/checkout', checkoutBody({ paymentMethod: 'CASH', promocode: undefined, deliveryDate: addDays(todayLocal(), 2) }))
        .expect(400);
      expect(res.body.message).toMatch(/Savatni yangilang/);
      await as(admin).patch(`/api/admin/clubs/kits/${homeKit}`, { isActive: true }).expect(200);
    });

    it('admin buyurtmalar jurnalida mijoz amallari yoziladi', async () => {
      const logs = await prisma.auditLog.findMany({ where: { category: { in: ['ORDER', 'PAYMENT'] } } });
      const actions = logs.map((l) => l.action);
      expect(actions).toEqual(expect.arrayContaining(['Buyurtma berildi', "To'lov qabul qilindi", 'Buyurtma bekor qilindi']));
    });
  });

  // ---------------------------------------------------------------------------
  it("Swagger'da yangi bo'limlar bor", async () => {
    const res = await api(app).get('/api/docs-json').expect(200);
    const paths = Object.keys(res.body.paths);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/catalog/categories',
        '/api/catalog/clubs',
        '/api/catalog/clubs/{id}',
        '/api/catalog/kits/{id}',
        '/api/cart',
        '/api/cart/items',
        '/api/addresses',
        '/api/checkout/delivery-slots',
        '/api/orders/checkout',
        '/api/orders/{id}/payment/confirm',
        '/api/admin/categories',
      ]),
    );
  });
  // ---------------------------------------------------------------------------
  describe('Superadmin sozlamalari mobil buyurtmaga qo‘llanadi', () => {
    const setRules = (value: object) => as(admin).put('/api/admin/settings/order.rules', { value }).expect(200);
    // Oldingi testlar slot sozlamasini o'zgartirgan va ertangi kunni to'ldirgan — band bo'lmagan 3-kun olinadi
    const checkout = () =>
      as(user).post('/api/orders/checkout', {
        addressId,
        deliveryDate: addDays(todayLocal(), 3),
        deliverySlot: '10:00-14:00',
        paymentMethod: 'CASH',
      });

    beforeEach(async () => {
      await as(user).delete('/api/cart');
    });

    afterAll(async () => {
      await setRules({});
      await as(admin).put('/api/admin/settings/order.bannedWords', { value: [] }).expect(200);
      await as(admin).put('/api/admin/settings/admin.general', { value: { maintenance: false } }).expect(200);
      await as(user).delete('/api/cart');
    });

    it('GET /app/config ochiq; taqiqlangan so‘zlar ro‘yxatini oshkor qilmaydi', async () => {
      await setRules({ minOrderSum: 123000, terms: 'Shartlar' });
      await as(admin).put('/api/admin/settings/order.bannedWords', { value: ['yomon'] }).expect(200);
      const res = await api(app).get('/api/app/config').expect(200);
      expect(res.body.rules).toMatchObject({ acceptOrders: true, minOrderSum: 123000, terms: 'Shartlar', maxQtyPerItem: 10 });
      expect(res.body.general).toMatchObject({ companyName: 'Formo', maintenance: false });
      expect(JSON.stringify(res.body)).not.toContain('yomon');
    });

    it('ism uzunligi, raqam oralig‘i va taqiqlangan so‘z savatga qo‘shishda rad etiladi', async () => {
      await setRules({ printNameMaxLength: 5, printNumberMax: 50 });
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', printName: 'ALEKSANDR' }).expect(400);
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', printNumber: '77' }).expect(400);
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', printName: 'YOMON1' }).expect(400);
      await setRules({});
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', printName: 'YOMON1' }).expect(400);
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', printName: 'ALI', printNumber: '10' }).expect(201);
    });

    it('bitta mahsulotdan maksimal dona va bolalar o‘lchamlari sozlamaga bo‘ysunadi', async () => {
      await setRules({ maxQtyPerItem: 2, allowKidsSizes: false });
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', quantity: 3 }).expect(400);
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S', quantity: 2 }).expect(201);
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: '4-5' }).expect(400);
    });

    it('buyurtma qabul qilish to‘xtatilsa yoki texnik tanaffus bo‘lsa — 503 va sabab matni', async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      await setRules({ acceptOrders: false, pausedMessage: 'Dam olish kunlari ishlamaymiz' });
      const paused = await checkout().expect(503);
      expect(paused.body.message).toContain('Dam olish');
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'M' }).expect(503);
      expect((await api(app).get('/api/app/config').expect(200)).body.rules.acceptOrders).toBe(false);

      await setRules({});
      await as(admin).put('/api/admin/settings/admin.general', { value: { maintenance: true } }).expect(200);
      await checkout().expect(503);
      await as(admin).put('/api/admin/settings/admin.general', { value: { maintenance: false } }).expect(200);
    });

    it('minimal summa va naqd to‘lov taqiqi rasmiylashtirishda tekshiriladi', async () => {
      await as(user).post('/api/cart/items', { kitId: awayKit, shirtSize: 'S' }).expect(201);
      await setRules({ minOrderSum: 10_000_000 });
      await checkout().expect(400);
      await setRules({ allowCash: false });
      await checkout().expect(400);
      await setRules({});
      await checkout().expect(201);
    });
    it('faol Push kampaniya mijoz bildirishnomalarida ko‘rinadi; qoralama va SMS ko‘rinmaydi', async () => {
      const mk = (body: object) => as(admin).post('/api/admin/campaigns', { audience: 'Barcha mijozlar', message: 'Xabar', ...body }).expect(201);
      await mk({ name: 'Chegirma haftasi', channel: 'PUSH', status: 'ACTIVE' });
      await mk({ name: 'Qoralama kampaniya', channel: 'PUSH' });
      await mk({ name: 'Faqat SMS', channel: 'SMS', status: 'ACTIVE' });
      const res = await as(user).get('/api/notifications').expect(200);
      const titles = res.body.items.map((n: { title: string }) => n.title);
      expect(titles).toContain('Chegirma haftasi');
      expect(titles).not.toContain('Qoralama kampaniya');
      expect(titles).not.toContain('Faqat SMS');
      await api(app).get('/api/notifications').expect(401);
      await as(admin).get('/api/notifications').expect(403);
    });
  });
});
