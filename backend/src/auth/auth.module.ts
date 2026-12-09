import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { StorageService } from '../storage/storage.service';
import { UploadsController } from '../storage/uploads.controller';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { SuperadminSeed } from './superadmin.seed';
import { SmsAuthController } from './sms-auth.controller';
import { SmsAuthService } from './sms-auth.service';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: { algorithm: 'HS256', expiresIn: config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, SmsAuthController, UploadsController],
  providers: [AuthService, SmsAuthService, JwtStrategy, SuperadminSeed, StorageService],
  exports: [AuthService],
})
export class AuthModule {}
