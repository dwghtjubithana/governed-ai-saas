import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { AuditModule } from './modules/audit/audit.module';
import { UsageModule } from './modules/usage/usage.module';
import { HealthModule } from './modules/health/health.module';
import { AgentsModule } from './modules/agents/agents.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { StrategiesModule } from './modules/strategies/strategies.module';
import { MarketDataModule } from './modules/market-data/market-data.module';
import { BacktestModule } from './modules/backtest/backtest.module';
import { LaneModule } from './modules/lanes/lane.module';
import { PaperTradingModule } from './modules/paper-trading/paper-trading.module';
import { LiveTradingModule } from './modules/live-trading/live-trading.module';
import { PaperBettingModule } from './modules/paper-betting/paper-betting.module';
import { LiveBettingModule } from './modules/live-betting/live-betting.module';
import { SportsDataModule } from './modules/sports-data/sports-data.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AlertsModule } from './modules/alerts/alerts.module';
// Learning & Adaptation
import { PreferencesModule } from './modules/preferences/preferences.module';
import { FeedbackModule } from './modules/feedback/feedback.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
// Security
import { SecurityModule } from './common/security';
// Common
import { CommonModule } from './common/common.module';
// Admin
import { AdminModule } from './modules/admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
    SecurityModule,
    // Rate limiting: More lenient in development/test, strict in production
    // Auth endpoints have stricter limits applied via decorators
    ThrottlerModule.forRoot(
      process.env.NODE_ENV === 'production'
        ? [
            {
              name: 'short',
              ttl: 1000, // 1 second
              limit: 10, // 10 requests per second
            },
            {
              name: 'medium',
              ttl: 60000, // 1 minute
              limit: 100, // 100 requests per minute
            },
            {
              name: 'long',
              ttl: 3600000, // 1 hour
              limit: 1000, // 1000 requests per hour
            },
          ]
        : [
            // Development/Test: Much higher limits for E2E testing
            {
              name: 'short',
              ttl: 1000,
              limit: 100, // 100 requests per second
            },
            {
              name: 'medium',
              ttl: 60000,
              limit: 1000, // 1000 requests per minute
            },
            {
              name: 'long',
              ttl: 3600000,
              limit: 10000, // 10000 requests per hour
            },
          ],
    ),
    PrismaModule,
    AuthModule,
    OrganizationsModule,
    AgentsModule,
    NotificationsModule,
    AuditModule,
    UsageModule,
    HealthModule,
    StrategiesModule,
    MarketDataModule,
    BacktestModule,
    LaneModule,
    PaperTradingModule,
    LiveTradingModule,
    PaperBettingModule,
    LiveBettingModule,
    SportsDataModule,
    AnalyticsModule,
    AlertsModule,
    // Learning & Adaptation
    PreferencesModule,
    FeedbackModule,
    KnowledgeModule,
    // Admin
    AdminModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Apply rate limiting globally
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
