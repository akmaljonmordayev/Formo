import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RulesService } from '../shop/rules.service';
import { TelegramAccountService } from './telegram-account.service';

describe('TelegramAccountService', () => {
  const prisma = {
    telegramAccount: { findUnique: jest.fn(), updateMany: jest.fn() },
    telegramAuthChallenge: { updateMany: jest.fn() },
    order: { count: jest.fn(), findMany: jest.fn() },
  };
  const rules = { general: jest.fn() };
  let service: TelegramAccountService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TelegramAccountService(prisma as unknown as PrismaService, rules as unknown as RulesService);
  });

  it('ulanmagan, nofaol yoki xodim hisobi uchun linked=false qaytaradi', async () => {
    prisma.telegramAccount.findUnique.mockResolvedValueOnce(null);
    await expect(service.status('100')).resolves.toEqual({ linked: false });

    prisma.telegramAccount.findUnique.mockResolvedValueOnce({
      language: 'uz',
      user: { id: 1, role: Role.TAILOR, isActive: true },
    });
    await expect(service.status('100')).resolves.toEqual({ linked: false });

    prisma.telegramAccount.findUnique.mockResolvedValueOnce({
      language: 'uz',
      user: { id: 2, role: Role.USER, isActive: false },
    });
    await expect(service.orders('100')).resolves.toEqual({ linked: false });
  });

  it('status(): faqat ulangan mijoz va tilni qaytaradi, balans maydonlarini bermaydi', async () => {
    prisma.telegramAccount.findUnique.mockResolvedValue({
      language: 'ru',
      user: { id: 5, role: Role.USER, isActive: true },
    });

    await expect(service.status('555')).resolves.toEqual({ linked: true, language: 'ru' });
  });

  it('setLanguage(): ochiq so‘rov va ulangan akkaunt tilini yangilaydi', async () => {
    prisma.telegramAuthChallenge.updateMany.mockResolvedValue({ count: 1 });
    prisma.telegramAccount.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.setLanguage('555', 'ru')).resolves.toEqual({ linked: true });
    expect(prisma.telegramAuthChallenge.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { language: 'ru' } }),
    );
    expect(prisma.telegramAccount.updateMany).toHaveBeenCalledWith({
      where: { telegramUserId: '555' },
      data: { language: 'ru' },
    });
  });

  it('orders(): oxirgi buyurtmalarni mijoz tilidagi statusLabel bilan qaytaradi', async () => {
    prisma.telegramAccount.findUnique.mockResolvedValue({
      language: 'ru',
      user: { id: 9, role: Role.USER, isActive: true },
    });
    prisma.order.findMany.mockResolvedValue([
      { id: 1, code: 'FRM-000001', status: 'DELIVERING', totalSum: 199000, paymentStatus: 'UNPAID', createdAt: new Date('2026-12-01T10:00:00Z') },
    ]);

    const res = await service.orders('777');
    expect(res).toEqual({
      linked: true,
      orders: [
        expect.objectContaining({ code: 'FRM-000001', statusLabel: 'Доставляется', totalSum: 199000 }),
      ],
    });
  });

  it('support(): superadmin umumiy sozlamasidan aloqa va ish vaqtini qaytaradi', async () => {
    rules.general.mockResolvedValue({
      supportPhone: '+998901234567',
      supportTelegram: '@formo_support',
      supportEmail: '',
      workHoursFrom: '09:00',
      workHoursTo: '21:00',
    });

    await expect(service.support()).resolves.toEqual({
      phone: '+998901234567',
      telegram: '@formo_support',
      email: null,
      workHours: '09:00–21:00',
    });
  });
});
