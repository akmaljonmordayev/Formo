import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { createHmac, randomInt } from 'crypto';
import { AuthService, ClientInfo, NEW_CUSTOMER_NAME, unusablePasswordHash } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { timingSafeEqualHex } from '../common/utils/timing-safe.util';

export const SMS_OTP_TTL_MS = 5 * 60 * 1000;
export const SMS_OTP_MAX_ATTEMPTS = 5;
export const SMS_OTP_MAX_SENDS_PER_HOUR = 3;
export const SMS_OTP_MAX_SENDS_PER_IP_PER_HOUR = 20;
export const SMS_OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const INVALID_CODE = "Tasdiqlash kodi noto'g'ri yoki muddati o'tgan";

type UsmsSendResponse = { id?: string | number; status?: string; error?: string };

@Injectable()
export class SmsAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  async start(phone: string, client: ClientInfo) {
    const reviewOtp = this.playReviewOtp(phone);
    const demoMode = this.isDemoMode();
    const credentials = demoMode || reviewOtp ? null : this.usmsCredentials();
    const now = new Date();
    const code = reviewOtp ?? String(randomInt(0, 100_000)).padStart(5, '0');
    const challenge = await this.prisma.$transaction(async (tx) => {
      // Serialize per-phone quota checks so simultaneous requests cannot bypass the limit.
      // IS NULL forces PostgreSQL to run the void-returning lock function while returning a Prisma-safe boolean.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${phone}, 0)) IS NULL`;
      const createdAfter = new Date(now.getTime() - HOUR_MS);
      const recentCount = await tx.smsAuthChallenge.count({ where: { phone, createdAt: { gte: createdAfter } } });
      if (recentCount >= SMS_OTP_MAX_SENDS_PER_HOUR) {
        throw new HttpException("Juda ko'p kod so'raldi. Keyinroq qayta urinib ko'ring", HttpStatus.TOO_MANY_REQUESTS);
      }
      if (client.ip) {
        const ipCount = await tx.smsAuthChallenge.count({
          where: { ip: client.ip.slice(0, 64), createdAt: { gte: createdAfter } },
        });
        if (ipCount >= SMS_OTP_MAX_SENDS_PER_IP_PER_HOUR) {
          throw new HttpException("Juda ko'p kod so'raldi. Keyinroq qayta urinib ko'ring", HttpStatus.TOO_MANY_REQUESTS);
        }
      }
      const latest = await tx.smsAuthChallenge.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } });
      if (latest && latest.createdAt.getTime() + SMS_OTP_RESEND_COOLDOWN_MS > now.getTime()) {
        throw new HttpException('Yangi kodni birozdan keyin so‘rang', HttpStatus.TOO_MANY_REQUESTS);
      }
      return tx.smsAuthChallenge.create({
        data: {
          phone,
          codeHash: this.codeHash('pending', code),
          codeExpiresAt: new Date(now.getTime() + SMS_OTP_TTL_MS + 30_000),
          ip: client.ip?.slice(0, 64),
        },
      });
    });

    try {
      // Code hash is bound to the database challenge id after creation.
      await this.prisma.smsAuthChallenge.update({
        where: { id: challenge.id },
        data: { codeHash: this.codeHash(challenge.id, code) },
      });
      const providerMessageId = reviewOtp
        ? 'play-review'
        : demoMode
          ? 'local-demo'
          : await this.sendSms(credentials!, phone, code);
      const sentAt = new Date();
      await this.prisma.smsAuthChallenge.update({
        where: { id: challenge.id },
        data: { codeSentAt: sentAt, codeExpiresAt: new Date(sentAt.getTime() + SMS_OTP_TTL_MS), providerMessageId },
      });
      await this.prisma.smsAuthChallenge.updateMany({
        where: { phone, id: { not: challenge.id }, consumedAt: null, failedAt: null },
        data: { failedAt: sentAt },
      });
      return {
        challengeId: challenge.id,
        expiresAt: new Date(sentAt.getTime() + SMS_OTP_TTL_MS),
        maskedPhone: this.maskPhone(phone),
        resendAfterSec: Math.ceil(SMS_OTP_RESEND_COOLDOWN_MS / 1000),
        codeLength: code.length,
        ...(reviewOtp && { reviewLogin: true }),
        ...(demoMode && !reviewOtp && { demoCode: code }),
      };
    } catch {
      await this.prisma.smsAuthChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { failedAt: new Date() },
      });
      throw new ServiceUnavailableException('SMS yuborilmadi. Birozdan keyin qayta urinib ko‘ring');
    }
  }

  async verify(challengeId: string, code: string, client: ClientInfo) {
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SmsAuthChallenge" WHERE "id" = ${challengeId} FOR UPDATE`;
      const challenge = await tx.smsAuthChallenge.findUnique({ where: { id: challengeId } });
      const now = new Date();
      const reviewAccount = challenge?.providerMessageId === 'play-review';
      if (
        !challenge || !challenge.codeSentAt || challenge.consumedAt || challenge.failedAt ||
        challenge.codeExpiresAt <= now || challenge.attempts >= SMS_OTP_MAX_ATTEMPTS
      ) return { error: 'invalid' as const };

      const ok = timingSafeEqualHex(this.codeHash(challenge.id, code), challenge.codeHash);
      if (!ok) {
        const attempts = challenge.attempts + 1;
        await tx.smsAuthChallenge.update({
          where: { id: challenge.id },
          data: { attempts, ...(attempts >= SMS_OTP_MAX_ATTEMPTS && { failedAt: now }) },
        });
        return { error: 'invalid' as const };
      }

      await tx.smsAuthChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } });
      let user = await tx.user.findUnique({ where: { phone: challenge.phone } });
      const isNewUser = !user;
      if (!user) {
        user = await tx.user.create({
          data: {
            phone: challenge.phone,
            fullName: reviewAccount ? 'Formo' : NEW_CUSTOMER_NAME,
            role: Role.USER,
            passwordHash: await unusablePasswordHash(),
          },
        });
      } else if (reviewAccount && user.fullName !== 'Formo' && user.role === Role.USER) {
        user = await tx.user.update({ where: { id: user.id }, data: { fullName: 'Formo' } });
      }
      if (user.role !== Role.USER) return { error: 'staff' as const };
      if (!user.isActive) return { error: 'blocked' as const };
      return { user, isNewUser };
    });

    if ('error' in result) {
      if (result.error === 'staff') throw new ForbiddenException('Bu hisob uchun parol bilan kiring');
      if (result.error === 'blocked') throw new ForbiddenException('Akkauntingiz bloklangan. Administratorga murojaat qiling');
      throw new UnauthorizedException(INVALID_CODE);
    }
    const tokens = await this.auth.issueTokens(result.user, client);
    return {
      ...tokens,
      isNewUser: result.isNewUser,
      profileComplete: result.user.fullName !== NEW_CUSTOMER_NAME && Boolean(result.user.gender) && result.user.age != null,
    };
  }

  private usmsCredentials() {
    const login = this.config.get<string>('USMS_LOGIN')?.trim();
    const secret = this.config.get<string>('USMS_SECRET')?.trim();
    const sender = this.config.get<string>('USMS_SENDER')?.trim();
    const templateId = Number(this.config.get<string>('USMS_TEMPLATE_ID'));
    if (!login || !secret || !sender || !Number.isSafeInteger(templateId) || templateId <= 0) {
      throw new ServiceUnavailableException('USMS SMS sozlamalari serverda to‘liq kiritilmagan');
    }
    return { login, secret, sender, templateId };
  }

  private isDemoMode() {
    const mode = this.config.get<string>('USMS_MODE')?.trim().toLowerCase() || 'live';
    if (mode === 'demo') {
      if (process.env.NODE_ENV !== 'development') {
        throw new ServiceUnavailableException('USMS demo rejimi faqat lokal development serverda ishlaydi');
      }
      return true;
    }
    if (mode !== 'live') {
      throw new ServiceUnavailableException('USMS_MODE qiymati live yoki demo bo‘lishi kerak');
    }
    return false;
  }

  /** Shared iOS/Google Play reviewer account; server variables can override the built-in test pair. */
  private playReviewOtp(phone: string) {
    const configuredPhone = this.config.get<string>('PLAY_REVIEW_PHONE')?.replace(/\D/g, '');
    const otp = this.config.get<string>('PLAY_REVIEW_OTP')?.trim();
    const reviewPhone = configuredPhone || '998905207878';
    const reviewOtp = otp || '123456';
    if (reviewPhone !== phone.replace(/\D/g, '')) return null;
    return reviewOtp;
  }

  private async sendSms(credentials: ReturnType<SmsAuthService['usmsCredentials']>, phone: string, code: string) {
    let response: Response;
    try {
      response = await fetch('https://usms.uz/api/v1/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credentials.login}:${credentials.secret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: phone.replace(/\D/g, ''),
          from: credentials.sender,
          template_id: credentials.templateId,
          params: { code },
        }),
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new ServiceUnavailableException('USMS bilan bog‘lanib bo‘lmadi');
    }
    const body = await response.json().catch(() => ({})) as UsmsSendResponse;
    if (!response.ok || body.error || body.id == null || body.status === 'failed') {
      throw new ServiceUnavailableException('USMS SMS so‘rovini qabul qilmadi');
    }
    return String(body.id);
  }

  private codeHash(challengeId: string, code: string) {
    const key = createHmac('sha256', this.config.getOrThrow<string>('JWT_ACCESS_SECRET')).update('formo-sms-otp').digest();
    return createHmac('sha256', key).update(`${challengeId}:${code}`).digest('hex');
  }

  private maskPhone(phone: string) {
    return phone.length === 13 ? `${phone.slice(0, 4)} ${phone.slice(4, 6)} *** ** ${phone.slice(11)}` : '***';
  }
}
