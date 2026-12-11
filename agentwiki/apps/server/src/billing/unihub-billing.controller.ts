import { Body, Controller, Get, Header, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CombinedAuthGuard } from '../core/auth/combined-auth.guard';
import { CurrentPrincipal } from '../core/auth/current-principal.decorator';
import { HumanOnlyGuard } from '../core/auth/human-only.guard';
import { UniHubBillingService } from './unihub-billing.service';

class CreateTopupDto {
  @IsIn(['wechat', 'alipay'])
  provider!: 'wechat' | 'alipay';

  @IsNumber()
  @Min(0.01)
  @Max(50000)
  amountYuan!: number;
}

class CheckoutProductDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  versionId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  tierId!: string;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(1000)
  quantity?: number;

  @IsOptional()
  @IsBoolean()
  autoRenew?: boolean;

  @IsOptional()
  @IsBoolean()
  upgrade?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  idempotencyKey?: string;
}

class AutoRenewDto {
  @IsBoolean()
  autoRenew!: boolean;
}

interface AuthenticatedPrincipal {
  userId: string;
  unihubSid?: string;
}

@Controller('billing')
@UseGuards(CombinedAuthGuard, HumanOnlyGuard)
export class UniHubBillingController {
  constructor(private readonly billing: UniHubBillingService) {}

  @Get('store')
  @Header('Cache-Control', 'no-store')
  async store(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.billing.getStoreSummary(principal.userId, principal.unihubSid);
  }

  @Get('quota')
  @Header('Cache-Control', 'no-store')
  async quota(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.billing.getQuotaSummary(principal.userId, principal.unihubSid);
  }

  @Post('topups')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async createTopup(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: CreateTopupDto,
  ) {
    return this.billing.createTopup(principal.userId, principal.unihubSid, dto);
  }

  @Get('topups/:id')
  @Header('Cache-Control', 'no-store')
  async topupStatus(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
  ) {
    return this.billing.getTopupStatus(principal.userId, principal.unihubSid, id);
  }

  @Post('checkout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async checkout(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() dto: CheckoutProductDto,
  ) {
    return this.billing.checkoutProduct(principal.userId, principal.unihubSid, dto);
  }

  @Put('subscriptions/:id/auto-renew')
  @Header('Cache-Control', 'no-store')
  async setAutoRenew(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('id') id: string,
    @Body() dto: AutoRenewDto,
  ) {
    return this.billing.setSubscriptionAutoRenew(principal.userId, principal.unihubSid, id, dto.autoRenew);
  }

  @Get('activity')
  @Header('Cache-Control', 'no-store')
  async activity(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.billing.getActivity(principal.userId, principal.unihubSid);
  }
}
