import { Body, Controller, Get, Header, HttpCode, Post, Req } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { SeamlessUniHubAuthService } from './seamless-unihub-auth.service';

class SeamlessPasswordLoginDto {
  @IsIn(['email', 'phone'])
  identifierType!: 'email' | 'phone';

  @IsString()
  @MinLength(1)
  @MaxLength(254)
  identifier!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;
}

class SeamlessSendCodeDto {
  @IsIn(['login', 'register', 'forgot_password'])
  intent!: 'login' | 'register' | 'forgot_password';

  @IsIn(['email', 'phone'])
  identifierType!: 'email' | 'phone';

  @IsString()
  @MinLength(1)
  @MaxLength(254)
  identifier!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  referralCode?: string;
}

class SeamlessResendCodeDto {
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  verificationId!: string;
}

class SeamlessVerifyCodeDto {
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  verificationId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  password?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  referralCode?: string;
}

class SeamlessMfaDto {
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  authorizationId!: string;

  @IsIn(['Totp', 'BackupCode'])
  factor!: 'Totp' | 'BackupCode';

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;
}

class SeamlessAuthorizeAccountDto {
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  authorizationId!: string;

  @IsString()
  @MinLength(32)
  @MaxLength(64)
  accountId!: string;
}

class SeamlessBindLegacyDto {
  @IsString()
  @MinLength(20)
  @MaxLength(128)
  linkToken!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string;
}

class SeamlessDeviceHandoffStartDto {
  @IsString()
  @MinLength(16)
  @MaxLength(2048)
  accessToken!: string;
}

class SeamlessDeviceHandoffExchangeDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{32,128}$/)
  handoffCode!: string;
}

@Controller('auth/unihub/seamless')
export class SeamlessUniHubController {
  constructor(private readonly service: SeamlessUniHubAuthService) {}

  @Get('methods')
  @Header('Cache-Control', 'no-store')
  async methods() {
    return this.service.getMethods();
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Body() dto: SeamlessPasswordLoginDto, @Req() req: Request) {
    return this.service.loginWithPassword(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('code/send')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async sendCode(@Body() dto: SeamlessSendCodeDto) {
    return this.service.sendVerificationCode(dto);
  }

  @Post('code/resend')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resendCode(@Body() dto: SeamlessResendCodeDto) {
    return this.service.resendVerificationCode(dto);
  }

  @Post('code/verify')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verifyCode(@Body() dto: SeamlessVerifyCodeDto, @Req() req: Request) {
    return this.service.verifyVerificationCode(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('mfa')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async verifyMfa(@Body() dto: SeamlessMfaDto, @Req() req: Request) {
    return this.service.verifyMfa(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('authorize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async authorize(@Body() dto: SeamlessAuthorizeAccountDto, @Req() req: Request) {
    return this.service.authorizeAccount(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('bind-legacy')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async bindLegacy(@Body() dto: SeamlessBindLegacyDto, @Req() req: Request) {
    return this.service.bindLegacyAccountWithPassword(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('device-handoff')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async startDeviceHandoff(@Body() dto: SeamlessDeviceHandoffStartDto, @Req() req: Request) {
    return this.service.startDeviceHandoff(dto, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('device-handoff/exchange')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async exchangeDeviceHandoff(@Body() dto: SeamlessDeviceHandoffExchangeDto) {
    return this.service.exchangeDeviceHandoff(dto);
  }
}
