import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { AuthModule } from '../auth/auth.module';
import { BacktestController } from './backtest.controller';
import { BacktestEngineService } from './backtest-engine.service';
import { SignalGeneratorService } from './signal-generator.service';
import { TradeSimulatorService } from './trade-simulator.service';
import { MetricsCalculatorService } from './metrics-calculator.service';
import { IndicatorsService } from './indicators.service';
import { MultiTimeframeService } from './multi-timeframe.service';
import { RegimeDetectorService } from './regime-detector.service';
import { WalkForwardService } from './walk-forward.service';
import { PositionSizerService } from './position-sizer.service';
import { CorrelationService } from './correlation.service';

@Module({
  imports: [PrismaModule, MarketDataModule, AuthModule],
  controllers: [BacktestController],
  providers: [
    BacktestEngineService,
    SignalGeneratorService,
    TradeSimulatorService,
    MetricsCalculatorService,
    IndicatorsService,
    MultiTimeframeService,
    RegimeDetectorService,
    WalkForwardService,
    PositionSizerService,
    CorrelationService,
  ],
  exports: [
    BacktestEngineService,
    SignalGeneratorService,
    TradeSimulatorService,
    MetricsCalculatorService,
    IndicatorsService,
    MultiTimeframeService,
    RegimeDetectorService,
    WalkForwardService,
    PositionSizerService,
    CorrelationService,
  ],
})
export class BacktestModule {}
