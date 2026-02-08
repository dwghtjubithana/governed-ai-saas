import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from './signal-generator.service';
import { TradeSimulatorService } from './trade-simulator.service';
import { MetricsCalculatorService } from './metrics-calculator.service';
import { MultiTimeframeService } from './multi-timeframe.service';
import { RegimeDetectorService } from './regime-detector.service';
import { PositionSizerService } from './position-sizer.service';
import { BacktestConfig } from './backtest.types';
import { Prisma } from '@prisma/client';
import { publishNotification } from '../notifications/notifications.bus';

@Injectable()
export class BacktestEngineService {
  private readonly logger = new Logger(BacktestEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketData: MarketDataService,
    private readonly signalGenerator: SignalGeneratorService,
    private readonly tradeSimulator: TradeSimulatorService,
    private readonly metricsCalculator: MetricsCalculatorService,
    private readonly multiTimeframe: MultiTimeframeService,
    private readonly regimeDetector: RegimeDetectorService,
    private readonly positionSizer: PositionSizerService,
  ) {}

  /**
   * Run a full backtest for a given BacktestRun ID.
   * This is the main orchestration method called by the queue worker.
   */
  async runBacktest(backtestId: string): Promise<void> {
    this.logger.log(`Starting backtest ${backtestId}`);

    try {
      // 1. Load the backtest run
      const run = await this.prisma.backtestRun.findUnique({
        where: { id: backtestId },
        include: {
          strategyVersion: {
            include: { strategy: true },
          },
        },
      });

      if (!run) {
        this.logger.error(`BacktestRun ${backtestId} not found`);
        return;
      }

      // 2. Update status to running
      await this.updateRun(backtestId, {
        status: 'running',
        startedAt: new Date(),
        progress: 5,
      });

      // 3. Extract backtest config from run config + version config
      const runConfig = (run.config ?? {}) as Record<string, unknown>;
      const versionConfig = (run.strategyVersion.config ?? {}) as Record<string, unknown>;
      const merged = { ...versionConfig, ...runConfig };

      const config: BacktestConfig = {
        pair: String(merged.pair ?? 'EURUSD'),
        timeframe: String(merged.timeframe ?? 'H1'),
        strategyType: (merged.strategyType as BacktestConfig['strategyType']) ?? 'sma_crossover',
        lotSize: Number(merged.lotSize ?? 0.01),
        takeProfit: merged.takeProfit ? Number(merged.takeProfit) : undefined,
        stopLoss: merged.stopLoss ? Number(merged.stopLoss) : undefined,
        startDate: merged.startDate ? String(merged.startDate) : undefined,
        endDate: merged.endDate ? String(merged.endDate) : undefined,
        // SMA
        fastPeriod: merged.fastPeriod ? Number(merged.fastPeriod) : undefined,
        slowPeriod: merged.slowPeriod ? Number(merged.slowPeriod) : undefined,
        // RSI
        rsiPeriod: merged.rsiPeriod ? Number(merged.rsiPeriod) : undefined,
        rsiOverbought: merged.rsiOverbought ? Number(merged.rsiOverbought) : undefined,
        rsiOversold: merged.rsiOversold ? Number(merged.rsiOversold) : undefined,
        // Breakout
        lookbackPeriod: merged.lookbackPeriod ? Number(merged.lookbackPeriod) : undefined,
        // MACD
        macdFast: merged.macdFast ? Number(merged.macdFast) : undefined,
        macdSlow: merged.macdSlow ? Number(merged.macdSlow) : undefined,
        macdSignal: merged.macdSignal ? Number(merged.macdSignal) : undefined,
        // Bollinger
        bbPeriod: merged.bbPeriod ? Number(merged.bbPeriod) : undefined,
        bbStdDev: merged.bbStdDev ? Number(merged.bbStdDev) : undefined,
        // EMA Ribbon
        emaFast: merged.emaFast ? Number(merged.emaFast) : undefined,
        emaMid: merged.emaMid ? Number(merged.emaMid) : undefined,
        emaSlow: merged.emaSlow ? Number(merged.emaSlow) : undefined,
        // Stochastic
        stochKPeriod: merged.stochKPeriod ? Number(merged.stochKPeriod) : undefined,
        stochDPeriod: merged.stochDPeriod ? Number(merged.stochDPeriod) : undefined,
        // Supertrend
        supertrendPeriod: merged.supertrendPeriod ? Number(merged.supertrendPeriod) : undefined,
        supertrendMultiplier: merged.supertrendMultiplier ? Number(merged.supertrendMultiplier) : undefined,
        // Volume
        volumeMultiplier: merged.volumeMultiplier ? Number(merged.volumeMultiplier) : undefined,
        // Multi-indicator
        confluenceThreshold: merged.confluenceThreshold ? Number(merged.confluenceThreshold) : undefined,
        // Friction
        spreadPips: merged.spreadPips ? Number(merged.spreadPips) : undefined,
        slippagePips: merged.slippagePips ? Number(merged.slippagePips) : undefined,
        commissionPerLot: merged.commissionPerLot ? Number(merged.commissionPerLot) : undefined,
        // Multi-timeframe
        useMultiTimeframe: merged.useMultiTimeframe === true,
        htfTimeframe: merged.htfTimeframe ? String(merged.htfTimeframe) : undefined,
        htfTrendMethod: (merged.htfTrendMethod as BacktestConfig['htfTrendMethod']) ?? undefined,
        // Position sizing
        positionSizing: (merged.positionSizing as BacktestConfig['positionSizing']) ?? undefined,
        riskPercentPerTrade: merged.riskPercentPerTrade ? Number(merged.riskPercentPerTrade) : undefined,
        atrMultiplier: merged.atrMultiplier ? Number(merged.atrMultiplier) : undefined,
        // Regime filter
        useRegimeFilter: merged.useRegimeFilter === true,
        regimeMethod: (merged.regimeMethod as BacktestConfig['regimeMethod']) ?? undefined,
      };

      // 4. Fetch market data
      this.logger.log(`Fetching candles for ${config.pair} ${config.timeframe}`);
      await this.updateRun(backtestId, { progress: 10 });

      const startDate = config.startDate
        ? new Date(config.startDate)
        : new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
      const endDate = config.endDate ? new Date(config.endDate) : new Date();

      const candles = await this.marketData.getCandles(
        config.pair,
        config.timeframe,
        startDate,
        endDate,
      );

      if (candles.length === 0) {
        await this.updateRun(backtestId, {
          status: 'failed',
          error: 'No market data available for the specified pair and timeframe',
          completedAt: new Date(),
          progress: 100,
        });
        return;
      }

      this.logger.log(`Got ${candles.length} candles`);
      await this.updateRun(backtestId, { progress: 30 });

      // 5. Generate signals
      this.logger.log(`Generating signals with strategy type: ${config.strategyType}`);
      let signals = this.signalGenerator.generateSignals(candles, config);
      this.logger.log(`Generated ${signals.length} signals`);

      // 5b. Regime filter (if enabled)
      if (config.useRegimeFilter && signals.length > 0) {
        const regime = this.regimeDetector.detectRegime(candles, config.regimeMethod);
        const shouldTrade = this.regimeDetector.shouldTradeInRegime(config.strategyType, regime);
        this.logger.log(`Regime: ${regime}, should trade: ${shouldTrade}`);
        if (!shouldTrade) {
          signals = [];
          this.logger.log(`Regime filter removed all signals (${regime} not suitable for ${config.strategyType})`);
        }
      }

      // 5c. Multi-timeframe filter (if enabled)
      if (config.useMultiTimeframe && signals.length > 0) {
        const htfTimeframe = config.htfTimeframe
          ?? this.multiTimeframe.getHigherTimeframe(config.timeframe);
        const htfMethod = config.htfTrendMethod ?? 'ema';

        this.logger.log(`Applying MTF filter: ${htfTimeframe} with ${htfMethod} method`);

        const htfCandles = await this.marketData.getCandles(
          config.pair,
          htfTimeframe,
          startDate,
          endDate,
        );

        if (htfCandles.length > 0) {
          const htfTrend = this.multiTimeframe.getHTFTrend(htfCandles, htfMethod);
          this.logger.log(`HTF trend (${htfTimeframe}): ${htfTrend}`);

          const beforeCount = signals.length;
          signals = this.multiTimeframe.filterSignalsByHTFTrend(signals, htfTrend);
          this.logger.log(`MTF filter: ${beforeCount} → ${signals.length} signals (${htfTrend})`);
        }
      }

      await this.updateRun(backtestId, { progress: 50 });

      // 6. Dynamic position sizing (if enabled)
      if (config.positionSizing && config.positionSizing !== 'fixed') {
        const initialBalance = config.lotSize * 100_000;
        const dynamicLot = this.positionSizer.calculateLotSize(config.positionSizing, {
          method: config.positionSizing,
          balance: initialBalance,
          lotSize: config.lotSize,
          riskPercent: config.riskPercentPerTrade ?? 1,
          atrMultiplier: config.atrMultiplier ?? 1.5,
          candles,
          slPips: config.stopLoss,
        });
        this.logger.log(`Position sizing (${config.positionSizing}): ${config.lotSize} → ${dynamicLot} lots`);
        config.lotSize = dynamicLot;
      }

      // 7. Simulate trades
      this.logger.log(`Simulating trades`);
      const trades = this.tradeSimulator.simulateTrades(candles, signals, config);
      this.logger.log(`Simulated ${trades.length} trades`);
      await this.updateRun(backtestId, { progress: 70 });

      // 7. Calculate metrics
      const metrics = this.metricsCalculator.calculate(trades, config.lotSize);
      this.logger.log(`Metrics: WR=${metrics.winRate}, DD=${metrics.maxDrawdown}, ROI=${metrics.roi}`);
      await this.updateRun(backtestId, { progress: 90 });

      // 8. Build summary
      const summary =
        `${config.strategyType} on ${config.pair} ${config.timeframe}: ` +
        `${metrics.totalTrades} trades, ${(metrics.winRate * 100).toFixed(1)}% win rate, ` +
        `${(metrics.roi * 100).toFixed(2)}% ROI, ` +
        `max DD ${(metrics.maxDrawdown * 100).toFixed(1)}%` +
        (config.useMultiTimeframe ? ` (MTF: ${config.htfTimeframe ?? 'auto'})` : '');

      // 9. Store results
      await this.updateRun(backtestId, {
        status: 'completed',
        summary,
        metrics: metrics as unknown as Prisma.InputJsonValue,
        trades: trades as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
        progress: 100,
      });

      // 10. Update StrategyVersion.metrics with latest backtest results
      await this.prisma.strategyVersion.update({
        where: { id: run.strategyVersionId },
        data: {
          metrics: {
            ...((run.strategyVersion.metrics ?? {}) as Record<string, unknown>),
            winRate: metrics.winRate,
            maxDrawdown: metrics.maxDrawdown,
            roi: metrics.roi,
            profitFactor: metrics.profitFactor,
            sharpeRatio: metrics.sharpeRatio,
            totalTrades: metrics.totalTrades,
            sampleSize: metrics.totalTrades,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      // 11. Emit WebSocket notification
      await this.emitBacktestEvent(backtestId, 'completed', {
        backtestId,
        strategyId: run.strategyVersion.strategyId,
        versionId: run.strategyVersionId,
        metrics,
        summary,
      });

      this.logger.log(`Backtest ${backtestId} completed successfully`);
    } catch (error) {
      this.logger.error(`Backtest ${backtestId} failed: ${error}`);
      await this.updateRun(backtestId, {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
        completedAt: new Date(),
        progress: 100,
      });

      await this.emitBacktestEvent(backtestId, 'failed', {
        backtestId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async updateRun(
    id: string,
    data: {
      status?: string;
      summary?: string;
      metrics?: Prisma.InputJsonValue;
      trades?: Prisma.InputJsonValue;
      config?: Prisma.InputJsonValue;
      progress?: number;
      error?: string;
      startedAt?: Date;
      completedAt?: Date;
    },
  ): Promise<void> {
    await this.prisma.backtestRun.update({
      where: { id },
      data,
    });
  }

  private async emitBacktestEvent(
    _backtestId: string,
    status: string,
    payload: unknown,
  ): Promise<void> {
    try {
      await publishNotification(`backtest:${status}`, payload);
    } catch (error) {
      this.logger.warn(`Failed to emit backtest event: ${error}`);
    }
  }
}
