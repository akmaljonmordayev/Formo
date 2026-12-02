const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const React = require('react');
const { mount } = require('./setup/render');

const src = (p) => path.join(__dirname, '..', 'src', p);
const useAuth = require(src('features/auth/index.js')).default;
const useCart = require(src('features/cart/index.js')).default;
const useOrders = require(src('features/orders/index.js')).default;
const { useAppStore } = require(src('store/appStore.js'));
const { saveAddress } = require(src('features/location/index.js'));
const { api, resetRefreshState } = require(src('services/api.js'));
const storage = require(src('utils/storage.js'));

const jsonRes = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * Mobil ilovaning to'liq funksional E2E oqimlari:
 * haqiqiy storage + api.js + useAuth + useAppStore + useCart + useOrders + saveAddress,
 * faqat tarmoq qatlami (global.fetch) ichki test serveri bilan simulyatsiya qilinadi.
 */
function createFakeServer() {
  const state = {
    accessToken: 'acc-1',
    refreshToken: 'ref-1',
    expireNextMe: false,
    user: { id: 7, phone: '+998901234567', fullName: 'Yangi mijoz', role: 'USER', gender: null, age: null },
    addresses: [],
    cartItems: [],
    promocode: null,
    orders: [],
    nextId: 1,
    calls: [],
  };

  const cartView = () => {
    const subtotal = state.cartItems.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const discount = state.promocode === 'FORMO10' ? Math.round(subtotal * 0.1) : 0;
    const delivery = state.addresses[0]?.region === 'TOSHKENT_SHAHRI' ? 25000 : 35000;
    return {
      items: state.cartItems,
      count: state.cartItems.reduce((s, i) => s + i.quantity, 0),
      promocode: state.promocode ? { code: state.promocode } : null,
      summary: { subtotal, discount, delivery: state.cartItems.length ? delivery : 0, total: Math.max(0, subtotal - discount + (state.cartItems.length ? delivery : 0)) },
    };
  };

  global.fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = (init.method || 'GET').toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    const auth = init.headers?.Authorization || init.headers?.authorization;
    state.calls.push({ method, path: u.pathname, body, auth });

    if (method === 'POST' && u.pathname === '/api/auth/telegram/start') {
      return jsonRes(200, { challengeId: '11111111-1111-4111-8111-111111111111', deepLink: 'https://t.me/formo_test_bot?start=e2e_start_token_0123456789', expiresInSec: 600, cooldownSec: 30 });
    }
    if (method === 'POST' && u.pathname === '/api/auth/telegram/verify') {
      if (body.code !== '48213') return jsonRes(401, { message: 'Tasdiqlash kodi noto‘g‘ri' });
      return jsonRes(200, { accessToken: state.accessToken, refreshToken: state.refreshToken, user: state.user, isNewUser: true });
    }
    if (method === 'POST' && u.pathname === '/api/auth/refresh') {
      if (body.refreshToken !== state.refreshToken) return jsonRes(401, { message: 'Invalid refresh' });
      state.accessToken = 'acc-2';
      state.refreshToken = 'ref-2';
      return jsonRes(200, { accessToken: state.accessToken, refreshToken: state.refreshToken });
    }
    if (method === 'POST' && u.pathname === '/api/auth/logout') {
      return jsonRes(200, { ok: true });
    }

    // Qolgan yo'llar Bearer token talab qiladi
    if (auth !== `Bearer ${state.accessToken}` || (u.pathname === '/api/auth/me' && method === 'GET' && state.expireNextMe)) {
      if (u.pathname === '/api/auth/me' && method === 'GET' && state.expireNextMe) state.expireNextMe = false;
      return jsonRes(401, { message: 'Unauthorized' });
    }

    if (method === 'GET' && u.pathname === '/api/auth/me') return jsonRes(200, state.user);
    if (method === 'PATCH' && u.pathname === '/api/auth/me') {
      state.user = { ...state.user, ...body };
      return jsonRes(200, state.user);
    }
    if (method === 'GET' && u.pathname === '/api/addresses') return jsonRes(200, state.addresses);
    if (method === 'POST' && u.pathname === '/api/addresses') {
      const addr = { id: state.nextId++, ...body, isDefault: state.addresses.length === 0 || Boolean(body.isDefault) };
      state.addresses.push(addr);
      return jsonRes(201, addr);
    }
    if (method === 'GET' && u.pathname === '/api/cart') return jsonRes(200, cartView());
    if (method === 'POST' && u.pathname === '/api/cart/items') {
      state.cartItems.push({ id: state.nextId++, ...body, quantity: body.quantity ?? 1, unitPrice: 180000 });
      return jsonRes(201, cartView());
    }
    if (method === 'POST' && u.pathname === '/api/cart/promocode') {
      if (body.code !== 'FORMO10') return jsonRes(400, { message: 'Promokod topilmadi' });
      state.promocode = body.code;
      return jsonRes(200, cartView());
    }
    if (method === 'POST' && u.pathname === '/api/orders/checkout') {
      const view = cartView();
      const order = {
        id: state.nextId++,
        code: `FRM-0000${state.orders.length + 1}`,
        status: 'NEW',
        paymentMethod: body.paymentMethod,
        totalSum: view.summary.total,
        items: view.items,
      };
      state.orders.unshift(order);
      state.cartItems = [];
      state.promocode = null;
      return jsonRes(201, order);
    }
    if (method === 'GET' && u.pathname === '/api/orders') return jsonRes(200, { items: state.orders });
    if (method === 'POST' && /\/api\/orders\/\d+\/cancel$/.test(u.pathname)) {
      const id = Number(u.pathname.split('/')[3]);
      const order = state.orders.find((o) => o.id === id);
      order.status = 'CANCELLED';
      return jsonRes(200, order);
    }
    return jsonRes(404, { message: 'Not found' });
  };

  return state;
}

describe('Mobil E2E funksional oqimlar', () => {
  beforeEach(() => {
    for (const k of Object.keys(global.__stubs.memory)) delete global.__stubs.memory[k];
    for (const k of Object.keys(global.__stubs.secureMemory)) delete global.__stubs.secureMemory[k];
    resetRefreshState?.();
  });

  it('E2E 1: til tanlash → Telegram login → profil to‘ldirish → 401 refresh → logout', async () => {
    const server = createFakeServer();
    let storeApi;
    let authApi;
    function AppHarness() {
      storeApi = useAppStore();
      authApi = useAuth();
      return null;
    }

    const app = mount(() => React.createElement(AppHarness));
    try {
      await new Promise((r) => setTimeout(r, 10));
      await app.flush();

      // 1. Birinchi ochilishda tilni tanlash va saqlash
      assert.equal(storeApi.languageChosen, false);
      storeApi.confirmLanguage('uzc');
      await app.flush();
      assert.equal(storeApi.language, 'uzc');
      assert.equal(storeApi.languageChosen, true);
      assert.equal(await storage.getItem('formo_language'), 'uzc');

      // 2. Telegram orqali kirish
      const start = await authApi.startTelegram('90 123 45 67');
      assert.match(start.deepLink, /t\.me\/formo_test_bot/);
      const verified = await authApi.verifyTelegram(start.challengeId, '48213');
      await app.flush();
      assert.equal(verified.isNewUser, true);
      assert.equal(authApi.isAuthenticated, true);
      assert.equal(await storage.getToken(), 'acc-1');

      // 3. Profilni to'ldirish
      await authApi.updateUser({ fullName: 'Otabek Olimov', gender: 'MALE', age: 25, height: 180, weight: 76 });
      await app.flush();
      assert.equal(authApi.user.fullName, 'Otabek Olimov');
      assert.equal(authApi.user.height, 180);

      // 4. Access token eskirganda avtomatik refresh + qayta so'rov
      server.expireNextMe = true;
      await authApi.refreshUser();
      await app.flush();
      assert.equal(await storage.getToken(), 'acc-2');
      assert.equal(authApi.isAuthenticated, true);

      // 5. Chiqish barcha tokenlarni tozalaydi
      await authApi.logout();
      await app.flush();
      assert.equal(authApi.isAuthenticated, false);
      assert.equal(await storage.getToken(), null);
      assert.equal(await storage.getRefreshToken(), null);
    } finally {
      app.unmount();
    }
  });

  it('E2E 2: manzil qo‘shish → savatga forma → promokod → buyurtma → bekor qilish', async () => {
    createFakeServer();
    await storage.setToken('acc-1');
    await storage.setRefreshToken('ref-1');

    let cartApi;
    let ordersApi;
    function ShopHarness() {
      cartApi = useCart(true);
      ordersApi = useOrders(true);
      return null;
    }

    const app = mount(() => React.createElement(ShopHarness));
    try {
      await new Promise((r) => setTimeout(r, 10));
      await app.flush();

      // 1. Manzil saqlash
      const addr = await saveAddress({
        label: 'Uy',
        region: 'TOSHKENT_SHAHRI',
        district: 'Chilonzor tumani',
        address: '9-mavze',
        house: '14',
        latitude: 41.28,
        longitude: 69.21,
      });
      assert.equal(addr.id, 1);

      // 2. Savatga forma qo'shish va promokod
      await cartApi.addItem({ kitId: 12, shirtSize: 'L', quantity: 1 });
      await app.flush();
      assert.equal(cartApi.count, 1);

      await cartApi.applyPromocode('FORMO10');
      await app.flush();
      assert.equal(cartApi.promocode, 'FORMO10');
      assert.equal(cartApi.summary.discount, 18000);

      // 3. Rasmiylashtirish (CASH)
      const order = await api.orders.checkout({
        addressId: addr.id,
        deliveryDate: '2026-12-03',
        deliverySlot: '10:00-14:00',
        paymentMethod: 'CASH',
      });
      assert.equal(order.code, 'FRM-00001');
      assert.equal(order.status, 'NEW');

      // Savat tozalanadi va buyurtmalar ro'yxatida ko'rinadi
      await cartApi.afterOrder();
      await ordersApi.refetch();
      await app.flush();
      assert.equal(cartApi.count, 0);
      assert.equal(ordersApi.orders.length, 1);

      // 4. Mijoz yangi buyurtmani bekor qiladi
      const cancelled = await api.orders.cancel(order.id);
      assert.equal(cancelled.status, 'CANCELLED');
    } finally {
      app.unmount();
    }
  });
});
