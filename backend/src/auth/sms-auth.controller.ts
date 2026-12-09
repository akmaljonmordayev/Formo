import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { AuthResponseDto } from './dto/auth-response.dto';
import { SmsStartDto, SmsVerifyDto } from './dto/sms-auth.dto';
import { SmsAuthService } from './sms-auth.service';

const AUTH_LIMIT = { default: { limit: Number(process.env.THROTTLE_AUTH_LIMIT ?? 10), ttl: 60_000 } };
const clientInfo = (req: Request) => ({ userAgent: req.headers['user-agent'], ip: req.ip });

@ApiTags('Auth')
@Controller('auth/sms')
export class SmsAuthController {
  constructor(private readonly sms: SmsAuthService) {}

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'USMS orqali SMS tasdiqlash kodini yuborish',
    description: 'Kod USMS tasdiqlagan shablon orqali yuboriladi. Raqam limiti: 3 ta/soat, IP limiti: 20 ta/soat, qayta yuborish oralig‘i 60 soniya.',
  })
  @ApiOkResponse({ description: 'SMS so‘rovi qabul qilindi; javobda challengeId va expiresAt bor' })
  @ApiTooManyRequestsResponse({ description: 'Telefon yoki IP uchun so‘rov limiti tugagan' })
  @ApiServiceUnavailableResponse({ description: 'USMS sozlanmagan yoki SMS so‘rovini qabul qilmagan' })
  start(@Body() dto: SmsStartDto, @Req() req: Request) {
    return this.sms.start(dto.phone, clientInfo(req));
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'SMS orqali kelgan bir martalik kodni tekshirish' })
  @ApiOkResponse({ type: AuthResponseDto, description: 'Sessiya ochiladi; telefon bazada bo‘lmasa mijoz hisobi yaratiladi' })
  @ApiUnauthorizedResponse({ description: 'Kod noto‘g‘ri, muddati o‘tgan yoki ishlatilgan' })
  @ApiForbiddenResponse({ description: 'Akkaunt bloklangan yoki xodim hisobi' })
  @ApiTooManyRequestsResponse({ description: 'Kod yuborish limiti tugagan' })
  verify(@Body() dto: SmsVerifyDto, @Req() req: Request) {
    return this.sms.verify(dto.challengeId, dto.code, clientInfo(req));
  }
}
