import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { AnalyticsService } from './analytics.service';
import { ComparisonService } from './comparison.service';
import { BettingAnalyticsService } from './betting-analytics.service';
import { AnalyticsController } from './analytics.controller';
import { PortfolioAnalyticsService } from './portfolio-analytics.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, ComparisonService, BettingAnalyticsService, PortfolioAnalyticsService],
  exports: [AnalyticsService, ComparisonService, BettingAnalyticsService, PortfolioAnalyticsService],
})
export class AnalyticsModule {}
