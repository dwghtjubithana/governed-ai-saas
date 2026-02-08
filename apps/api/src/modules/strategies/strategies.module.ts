import { Module } from '@nestjs/common';
import { StrategiesController } from './strategies.controller';
import { PortfoliosController } from './portfolios.controller';
import { DeploymentsController } from './deployments.controller';
import { StrategiesService } from './strategies.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { SecurityModule } from '../../common/security';
import { BacktestModule } from '../backtest/backtest.module';
import { PaperTradingModule } from '../paper-trading/paper-trading.module';
import { LiveTradingModule } from '../live-trading/live-trading.module';
import { PaperBettingModule } from '../paper-betting/paper-betting.module';
import { LiveBettingModule } from '../live-betting/live-betting.module';

@Module({
  imports: [PrismaModule, AuthModule, AuditModule, SecurityModule, BacktestModule, PaperTradingModule, LiveTradingModule, PaperBettingModule, LiveBettingModule],
  controllers: [StrategiesController, PortfoliosController, DeploymentsController],
  providers: [StrategiesService],
})
export class StrategiesModule {}
