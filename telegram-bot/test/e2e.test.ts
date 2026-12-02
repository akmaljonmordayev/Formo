import assert from 'node:assert/strict';
import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { BackendClient } from '../src/backend';
import { RecentIds } from '../src/dedupe';
import { handleUpdate } from '../src/handlers';
import { T } from '../src/i18n';
import { Logger } from '../src/log';
import { drainOutbox } from '../src/outbox';
import { RateLimiter } from '../src/ratelimit';
import { createBotServer } from '../src/server';
import { UserSessions } from '../src/session';
import { TelegramApi } from '../src/telegram';
import { INTERNAL, TOKEN } from './helpers';

const readJson = (req: IncomingMessage) =>
  new Promise<Record<string, unknown>>((resolve, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => resolve(raw ? JSON.parse(raw) : {}));
    req.on('error', reject);
  });

const respond = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const listen = (srv: ReturnType<typeof createServer>) =>
  new Promise<string>((resolve) => {
    srv.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`));
  });

const waitFor = async (fn: () => boolean, timeoutMs = 2000) => {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe('Telegram bot E2E (Webhook HTTP → Backend HTTP → Telegram HTTP)', () => {
  const SECRET = 'e2e-webhook-secret-token';
  const START_TOKEN = 'E2eStartToken0123456789_abcdefghijk';
  const tgCalls: { method: string; body: Record<string, unknown> }[] = [];
  const backendCalls: { path: string; body: Record<string, unknown> }[] = [];
  const outboxReports: Record<string, unknown>[] = [];
  let linked = false;
  let storedLang: string | null = null;
  let outboxItems: { id: number; chatId: string; text: string; attempts: number; menuLang?: string | null }[] = [];

  let tgUrl = '';
  let backendUrl = '';
  let botUrl = '';
  let tgSrv: ReturnType<typeof createServer>;
  let backendSrv: ReturnType<typeof createServer>;
  let botSrv: ReturnType<typeof createServer>;
  let backendClient: BackendClient;
  let tgApi: TelegramApi;
  const log: Logger = { info: () => {}, warn: () => {}, error: () => {} };

  before(async () => {
    tgSrv = createServer(async (req, res) => {
      const method = (req.url ?? '').split('/').pop() || '';
      const body = await readJson(req);
      tgCalls.push({ method, body });
      respond(res, 200, { ok: true, result: { message_id: tgCalls.length } });
    });

    backendSrv = createServer(async (req, res) => {
      if (req.headers.authorization !== `Bearer ${INTERNAL}`) return respond(res, 401, { message: 'Unauthorized' });
      const path = (req.url ?? '').split('?')[0];
      if (req.method === 'GET' && path === '/api/internal/telegram/outbox') {
        const batch = outboxItems.splice(0, 20);
        return respond(res, 200, batch);
      }
      const body = await readJson(req);
      backendCalls.push({ path, body });
      if (path === '/api/internal/telegram/hello') return respond(res, 200, { linked, language: storedLang, login: null });
      if (path === '/api/internal/telegram/status') return respond(res, 200, linked ? { linked: true, language: storedLang } : { linked: false });
      if (path === '/api/internal/telegram/language') {
        storedLang = String(body.language);
        return respond(res, 200, { linked });
      }
      if (path === '/api/internal/telegram/claim') return respond(res, 200, { result: 'CONTACT_REQUIRED', maskedPhone: '+998 90 *** ** 67' });
      if (path === '/api/internal/telegram/contact') {
        linked = true;
        return respond(res, 200, { result: 'CODE', code: '73915', expiresInSec: 300, maskedPhone: '+998 90 *** ** 67' });
      }
      if (path === '/api/internal/telegram/resend') {
        return respond(res, 200, { result: 'CODE', code: '84210', expiresInSec: 300, maskedPhone: '+998 90 *** ** 67' });
      }
      if (path === '/api/internal/telegram/orders') {
        return respond(res, 200, {
          linked,
          orders: [{ id: 10, code: 'FRM-000010', status: 'DELIVERING', statusLabel: 'Yetkazilmoqda', totalSum: 250000, createdAt: '2026-12-01T10:00:00Z' }],
        });
      }
      if (path === '/api/internal/telegram/stop') {
        linked = false;
        return respond(res, 200, { linked: true });
      }
      if (/\/api\/internal\/telegram\/outbox\/\d+\/result$/.test(path)) {
        outboxReports.push(body);
        return respond(res, 200, { ok: true });
      }
      return respond(res, 404, { message: 'Not Found' });
    });

    tgUrl = await listen(tgSrv);
    backendUrl = await listen(backendSrv);
    tgApi = new TelegramApi(TOKEN, tgUrl);
    backendClient = new BackendClient(`${backendUrl}/api`, INTERNAL);
    const deps = {
      tg: tgApi,
      backend: backendClient,
      log,
      dedupe: new RecentIds(),
      sessions: new UserSessions(),
      limiter: new RateLimiter(),
    };
    botSrv = createBotServer({
      webhook: { path: '/webhook', secret: SECRET },
      process: (u) => handleUpdate(u, deps),
      log,
    });
    botUrl = await listen(botSrv);
  });

  after(async () => {
    await Promise.all([
      new Promise<void>((r) => botSrv.close(() => r())),
      new Promise<void>((r) => backendSrv.close(() => r())),
      new Promise<void>((r) => tgSrv.close(() => r())),
    ]);
  });

  const postWebhook = (update: object) =>
    fetch(`${botUrl}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-telegram-bot-api-secret-token': SECRET },
      body: JSON.stringify(update),
    });

  it('to‘liq mijoz yo‘li: /start <token> → til → kontakt → kod → buyurtmalar → /balance rad → outbox → /stop', async () => {
    const uid = 99887766;
    let updateId = 100;

    // 1. Birinchi /start <token> → til tanlash so'raladi
    const r1 = await postWebhook({
      update_id: updateId++,
      message: { message_id: 1, from: { id: uid, is_bot: false, first_name: 'Otabek' }, chat: { id: uid, type: 'private' }, text: `/start ${START_TOKEN}` },
    });
    assert.equal(r1.status, 200);
    await waitFor(() => tgCalls.length >= 1);
    assert.match(String(tgCalls[0].body.text), /Tilni tanlang/);

    // 2. Til tanlash (uz) → backend claim + telefon raqami so'raladi
    await postWebhook({
      update_id: updateId++,
      callback_query: { id: 'cb1', from: { id: uid, is_bot: false }, data: 'lang:uz', message: { chat: { id: uid, type: 'private' } } },
    });
    await waitFor(() => tgCalls.some((c) => c.method === 'sendMessage' && String(c.body.text).includes('+998 90 *** ** 67')));
    assert.ok(backendCalls.some((c) => c.path === '/api/internal/telegram/claim'));

    // 3. Kontakt yuborish → OTP kodi keladi
    await postWebhook({
      update_id: updateId++,
      message: {
        message_id: 2,
        from: { id: uid, is_bot: false },
        chat: { id: uid, type: 'private' },
        contact: { phone_number: '+998901234567', user_id: uid },
      },
    });
    await waitFor(() => tgCalls.some((c) => String(c.body.text).includes('<code>73915</code>')));

    // 4. "Yangi kod" tugmasi → resend HTTP chaqiruvi va yangi kod
    await postWebhook({
      update_id: updateId++,
      callback_query: { id: 'cb2', from: { id: uid, is_bot: false }, data: 'resend', message: { chat: { id: uid, type: 'private' } } },
    });
    await waitFor(() => tgCalls.some((c) => String(c.body.text).includes('<code>84210</code>')));

    // 5. Buyurtmalar menyusi → backend /orders va menyuda balans yo'q
    await postWebhook({
      update_id: updateId++,
      message: { message_id: 3, from: { id: uid, is_bot: false }, chat: { id: uid, type: 'private' }, text: T.uz.menu.orders },
    });
    await waitFor(() => tgCalls.some((c) => String(c.body.text).includes('FRM-000010')));
    const ordersMsg = tgCalls.find((c) => String(c.body.text).includes('FRM-000010'))!;
    const menuLabels = ((ordersMsg.body.reply_markup as { keyboard: { text: string }[][] }).keyboard).flat().map((b) => b.text);
    assert.equal(menuLabels.some((l) => /balans/i.test(l)), false);

    // 6. Eski /balance va /topup buyruqlari balans endpointini chaqirmaydi
    const countBefore = tgCalls.length;
    await postWebhook({
      update_id: updateId++,
      message: { message_id: 4, from: { id: uid, is_bot: false }, chat: { id: uid, type: 'private' }, text: '/balance' },
    });
    await waitFor(() => tgCalls.length > countBefore);
    assert.equal(backendCalls.some((c) => c.path.includes('balance')), false);

    // 7. Outbox navbatidan buyurtma xabarini yuborish va SENT hisoboti
    outboxItems.push({ id: 55, chatId: String(uid), text: '📦 FRM-000010 holati: Yetkazilmoqda', attempts: 1, menuLang: 'uz' });
    const drained = await drainOutbox(backendClient, tgApi, log);
    assert.equal(drained, 1);
    assert.deepEqual(outboxReports, [{ result: 'SENT' }]);
    assert.ok(tgCalls.some((c) => String(c.body.text) === '📦 FRM-000010 holati: Yetkazilmoqda'));

    // 8. /stop → xabarlar o'chiriladi
    const stopCount = tgCalls.length;
    await postWebhook({
      update_id: updateId++,
      message: { message_id: 5, from: { id: uid, is_bot: false }, chat: { id: uid, type: 'private' }, text: '/stop' },
    });
    await waitFor(() => tgCalls.length > stopCount);
    assert.ok(backendCalls.some((c) => c.path === '/api/internal/telegram/stop'));
  });
});
