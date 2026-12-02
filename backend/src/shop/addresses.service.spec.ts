import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AddressesService, MAX_ADDRESSES, formatAddress, houseLabel } from './addresses.service';

describe('AddressesService', () => {
  const tx = {
    address: {
      updateMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findFirst: jest.fn(),
    },
  };
  const prisma = {
    address: { findMany: jest.fn(), findFirst: jest.fn(), count: jest.fn() },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  let service: AddressesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AddressesService(prisma as unknown as PrismaService);
  });

  it('houseLabel va formatAddress takrorsiz bir qatorli manzil tuzadi', () => {
    expect(houseLabel('32')).toBe('32-uy');
    expect(houseLabel('12-dom')).toBe('12-dom');
    expect(houseLabel('   ')).toBeNull();

    expect(
      formatAddress({
        region: 'TOSHKENT_SHAHRI',
        district: 'Chilonzor tumani',
        address: 'Chilonzor tumani, 9-mavze',
        house: '14',
        apartment: '5-xonadon',
      }),
    ).toBe('Toshkent shahri, Chilonzor tumani, 9-mavze, 14-uy, 5-xonadon');
  });

  it('create(): maksimal manzil sonidan oshsa BadRequestException tashlaydi', async () => {
    prisma.address.count.mockResolvedValue(MAX_ADDRESSES);
    await expect(service.create(1, { label: 'Uy', address: 'Chilonzor 9' })).rejects.toThrow(BadRequestException);
  });

  it('create(): birinchi manzil avtomatik isDefault=true bo‘ladi', async () => {
    prisma.address.count.mockResolvedValue(0);
    tx.address.create.mockResolvedValue({ id: 10, isDefault: true });

    const res = await service.create(1, {
      label: 'Uy',
      region: 'TOSHKENT_SHAHRI',
      district: 'Chilonzor tumani',
      address: '9-mavze',
      latitude: 41.28,
      longitude: 69.21,
    });
    expect(res).toEqual({ id: 10, isDefault: true });
    expect(tx.address.updateMany).toHaveBeenCalledWith({ where: { userId: 1 }, data: { isDefault: false } });
  });

  it('create(): Toshkent shahridan tashqaridagi koordinatani rad etadi', async () => {
    prisma.address.count.mockResolvedValue(0);
    await expect(
      service.create(1, {
        label: 'Uy',
        region: 'TOSHKENT_SHAHRI',
        address: '9-mavze',
        latitude: 39.65,
        longitude: 66.96,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('get(): begona yoki mavjud bo‘lmagan manzil uchun NotFoundException', async () => {
    prisma.address.findFirst.mockResolvedValue(null);
    await expect(service.get(1, 999)).rejects.toThrow(NotFoundException);
  });

  it('remove(): asosiy manzil o‘chirilsa oxirgi qolganini asosiy qiladi', async () => {
    prisma.address.findFirst.mockResolvedValue({ id: 5, isDefault: true });
    tx.address.findFirst.mockResolvedValue({ id: 4 });

    await expect(service.remove(1, 5)).resolves.toEqual({ message: "Manzil o'chirildi" });
    expect(tx.address.delete).toHaveBeenCalledWith({ where: { id: 5 } });
    expect(tx.address.update).toHaveBeenCalledWith({ where: { id: 4 }, data: { isDefault: true } });
  });
});
