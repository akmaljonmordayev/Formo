import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, Matches } from 'class-validator';
import { NormalizePhone, UZ_PHONE_MESSAGE, UZ_PHONE_REGEX } from '../../common/utils/phone';

export class SmsStartDto {
  @ApiProperty({ example: '+998901234567' })
  @NormalizePhone()
  @Matches(UZ_PHONE_REGEX, { message: UZ_PHONE_MESSAGE })
  phone: string;
}

export class SmsVerifyDto {
  @ApiProperty({ description: '`POST /auth/sms/start` javobidagi challengeId' })
  @IsUUID('4', { message: "So'rov identifikatori noto'g'ri" })
  challengeId: string;

  @ApiProperty({ example: '48213', description: 'SMS OTP: 5 xonali; Play review akkaunti: 6 xonali' })
  @IsString()
  @Matches(/^\d{5,6}$/, { message: '5 yoki 6 xonali kodni kiriting' })
  code: string;
}
