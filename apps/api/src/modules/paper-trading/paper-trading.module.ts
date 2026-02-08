import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { BacktestModule } from '../backtest/backtest.module';
import { AuthModule } from '../auth/auth.module';
import { PaperTradingController } from './paper-trading.controller';
import { PaperTradingService } from './paper-trading.service';
import { PaperTradingEngineService } from './paper-trading-engine.service';

@Module({
  imports: [PrismaModule, MarketDataModule, BacktestModule, AuthModule],
  controllers: [PaperTradingController],
  providers: [PaperTradingService, PaperTradingEngineService],
  exports: [PaperTradingService],
})
export class PaperTradingModule implements OnModuleInit {
  private readonly logger = new Logger(PaperTradingModule.name);

  constructor(private readonly paperTradingService: PaperTradingService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.paperTradingService.resumeAllActive();
    } catch (error) {
      this.logger.error(`Failed to resume active paper deployments: ${error}`);
    }
  }
}
