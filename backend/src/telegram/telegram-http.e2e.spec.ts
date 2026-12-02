import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { loginTexts } from './bot-texts';
import { InternalTokenGuard } from './internal-token.guard';
import { TelegramAccountService } from './telegram-account.service';
import { TelegramAuthService } from './telegram-auth.service';
import { TelegramInternalController } from './telegram-internal.controller';
import { TelegramOutboxService } from './telegram-outbox.service';

describe('TelegramInternalController HTTP E2E', () => {
  const INTERNAL = 'test-internal-token-0123456789abcdef0123';
  let app: INestApplication;

  const auth = {
    claim: jest.fn(),
    contact: jest.fn(),
    resend: jest.fn(),
    hello: jest.fn(),
    stop: jest.fn(),
  };
  const outbox = {
    lease: jest.fn(),
    report: jest.fn(),
  };
  const account = {
    me: jest.fn(),
    status: jest.fn(),
    setLanguage: jest.fn(),
    orders: jest.fn(),
    support: jest.fn(),
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [TelegramInternalController],
      providers: [
        InternalTokenGuard,
        { provide: ConfigService, useValue: { get: (k: string) => (k === 'TELEGRAM_INTERNAL_TOKEN' ? INTERNAL : undefined) } },
        { provide: TelegramAuthService, useValue: auth },
        { provide: TelegramOutboxService, useValue: outbox },
        { provide: TelegramAccountService, useValue: account },
      ],
    }).compile();

    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('loginTexts.linked barcha tillarda balansni tilga olmaydi', () => {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      expect(loginTexts.linked(lang)).not.toMatch(/balans|баланс|balance/i);
    }
  });

  it('ichki tokensiz yoki noto‘g‘ri token bilan — 401', async () => {
    await request(app.getHttpServer()).post('/api/internal/telegram/status').send({ telegramUserId: '1' }).expect(401);
    await request(app.getHttpServer())
      .post('/api/internal/telegram/status')
      .set('Authorization', 'Bearer wrong')
      .send({ telegramUserId: '1' })
      .expect(401);
  });

  it('/api/internal/telegram/balance olib tashlangan (404)', async () => {
    await request(app.getHttpServer())
      .post('/api/internal/telegram/balance')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .send({ telegramUserId: '1' })
      .expect(404);
  });

  it('orders va language HTTP pipeline: validatsiya + servis chaqiruvi', async () => {
    account.setLanguage.mockResolvedValue({ linked: true });
    account.orders.mockResolvedValue({
      linked: true,
      orders: [{ id: 1, code: 'FRM-000001', status: 'NEW', statusLabel: 'Yuborildi', totalSum: 150000 }],
    });

    await request(app.getHttpServer())
      .post('/api/internal/telegram/language')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .send({ telegramUserId: '12345', language: 'fr' })
      .expect(400);

    const langRes = await request(app.getHttpServer())
      .post('/api/internal/telegram/language')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .send({ telegramUserId: '12345', language: 'uz' })
      .expect(200);
    expect(langRes.body).toEqual({ linked: true });

    const ordersRes = await request(app.getHttpServer())
      .post('/api/internal/telegram/orders')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .send({ telegramUserId: '12345' })
      .expect(200);
    expect(ordersRes.body.orders[0].code).toBe('FRM-000001');
  });

  it('outbox lease va report HTTP orqali ishlaydi', async () => {
    outbox.lease.mockResolvedValue([{ id: 7, chatId: '12345', text: 'Buyurtma', attempts: 1, menuLang: 'uz' }]);
    outbox.report.mockResolvedValue(undefined);

    const leased = await request(app.getHttpServer())
      .get('/api/internal/telegram/outbox?limit=10')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .expect(200);
    expect(leased.body).toHaveLength(1);

    await request(app.getHttpServer())
      .post('/api/internal/telegram/outbox/7/result')
      .set('Authorization', `Bearer ${INTERNAL}`)
      .send({ result: 'SENT' })
      .expect(200);
    expect(outbox.report).toHaveBeenCalledWith(7, 'SENT', undefined);
  });
});
