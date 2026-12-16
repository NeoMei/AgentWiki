import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../core/auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { RedisModule } from '../database/redis.module';
import { UniHubBillingController } from './unihub-billing.controller';
import { UniHubBillingService } from './unihub-billing.service';
import { UniHubManagedKeyService } from './unihub-managed-key.service';
import { UniHubQuotaService } from './unihub-quota.service';

@Global()
@Module({
  imports: [DatabaseModule, RedisModule, AuthModule],
  controllers: [UniHubBillingController],
  providers: [
    UniHubManagedKeyService,
    UniHubQuotaService,
    UniHubBillingService,
    { provide: 'UNIHUB_ASSIST_PROVIDER_RESOLVER', useExisting: UniHubManagedKeyService },
  ],
  exports: [
    UniHubManagedKeyService,
    UniHubQuotaService,
    UniHubBillingService,
    'UNIHUB_ASSIST_PROVIDER_RESOLVER',
  ],
})
export class UniHubBillingModule {}
