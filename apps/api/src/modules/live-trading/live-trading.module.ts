import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { BacktestModule } from '../backtest/backtest.module';
import { AuthModule } from '../auth/auth.module';
import { LiveTradingController } from './live-trading.controller';
import { ConnectorsInfoController } from './connectors-info.controller';
import { LiveTradingService } from './live-trading.service';
import { LiveTradingEngineService } from './live-trading-engine.service';
import { ConnectorFactoryService } from './connector-factory.service';
import { RiskControlsService } from './risk-controls.service';

@Module({
  imports: [PrismaModule, MarketDataModule, BacktestModule, AuthModule],
  controllers: [LiveTradingController, ConnectorsInfoController],
  providers: [
    LiveTradingService,
    LiveTradingEngineService,
    ConnectorFactoryService,
    RiskControlsService,
  ],
  exports: [LiveTradingService],
})
export class LiveTradingModule implements OnModuleInit {
  private readonly logger = new Logger(LiveTradingModule.name);

  constructor(private readonly liveTradingService: LiveTradingService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.liveTradingService.resumeAllActive();
    } catch (error) {
      this.logger.error(`Failed to resume active live deployments: ${error}`);
    }
  }
}
