import { AppLoginClient } from './unihub/app-login-client';
import { AppLoginFlow } from './unihub/app-login-flow';
import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { ApiKeyStrategy } from './api-key.strategy';
import { CombinedAuthGuard } from './combined-auth.guard';
import { DatabaseModule } from '../../database/database.module';
import { HumanOnlyGuard } from './human-only.guard';
import { RedisModule } from '../../database/redis.module';
import { UniHubClient } from './unihub/unihub-client';
import { UniHubSessionService } from './unihub/unihub-session.service';
import { UniHubController } from './unihub/unihub.controller';
import { UniHubLifecycleService } from './unihub/unihub-lifecycle.service';
import { UniHubNativeSessionService } from './unihub/unihub-native-session.service';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error('JWT_SECRET environment variable is required');
        }
        return {
          secret,
          signOptions: { expiresIn: '7d' },
        };
      },
    }),
  ],
  providers: [AppLoginClient, AppLoginFlow, AuthService, JwtStrategy, ApiKeyStrategy, CombinedAuthGuard, HumanOnlyGuard, UniHubClient, UniHubSessionService, UniHubLifecycleService, UniHubNativeSessionService],
  controllers: [AuthController, UniHubController],
  exports: [AuthService, CombinedAuthGuard, HumanOnlyGuard, JwtModule],
})
export class AuthModule {}
