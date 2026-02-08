import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { AlertsService, AlertMetrics } from '../alerts/alerts.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from '../backtest/signal-generator.service';
import { BacktestConfig, SignalEvent } from '../backtest/backtest.types';
import { Candle } from '../market-data/market-data.types';
import {
  PaperTradingConfig,
  PaperTradingState,
  PaperTickResult,
  PaperPositionData,
} from './paper-trading.types';

/** Standard pip sizes per pair (duplicated from trade-simulator) */
const PIP_SIZES: Record<string, number> = {
  XAUUSD: 0.1,
  USDJPY: 0.01,
  EURJPY: 0.01,
  GBPJPY: 0.01,
  AUDJPY: 0.01,
  NZDJPY: 0.01,
  CADJPY: 0.01,
  CHFJPY: 0.01,
};
const DEFAULT_PIP_SIZE = 0.0001;

@Injectable()
export class PaperTradingEngineService {
  private readonly logger = new Logger(PaperTradingEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketData: MarketDataService,
    private readonly signalGenerator: SignalGeneratorService,
    @Optional() @Inject(AlertsService)
    private readonly alertsService?: AlertsService,
  ) {}

  async initializeAccount(
    deploymentId: string,
    config: PaperTradingConfig,
  ): Promise<void> {
    const balance = config.initialBalance ?? 10000;
    await this.prisma.paperAccount.create({
      data: {
        deploymentId,
        initialBalance: balance,
        balance,
        equity: balance,
      },
    });
    this.logger.log(
      `Initialized paper account for deployment ${deploymentId} with $${balance}`,
    );
  }

  async processTick(deploymentId: string): Promise<PaperTickResult | null> {
    // 1. Load deployment with relations
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: { include: { strategy: true } },
        paperAccount: true,
      },
    });

    if (!deployment) {
      this.logger.warn(`Deployment ${deploymentId} not found`);
      return null;
    }

    if (deployment.status !== 'running') {
      return null;
    }

    if (!deployment.paperAccount) {
      this.logger.warn(`No paper account for deployment ${deploymentId}`);
      return null;
    }

    const account = deployment.paperAccount;
    const config = this.extractConfig(deployment);
    const state = this.getState(deployment);

    // 2. Fetch new candles since last processed date
    const since = state.lastProcessedCandleDate
      ? new Date(state.lastProcessedCandleDate)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // 30 days ago for first tick

    const newCandles = await this.marketData.getCandles(
      config.pair,
      config.timeframe,
      since,
      new Date(),
    );

    if (newCandles.length === 0) {
      // Update heartbeat even with no new data
      await this.updateHeartbeat(deploymentId);
      state.tickCount++;
      await this.saveState(deploymentId, state);
      return {
        newSignals: [],
        positionsOpened: [],
        positionsClosed: [],
        balance: account.balance,
        equity: account.equity,
        unrealizedPnl: account.unrealizedPnl,
        realizedPnl: account.realizedPnl,
        openPositionCount: 0,
      };
    }

    // 3. Update candle buffer with new data
    const requiredBufferSize = this.getRequiredBufferSize(config);
    const existingBuffer = state.candleBuffer.map((c) => ({
      ...c,
      date: new Date(c.date),
    }));

    // Merge: keep existing buffer, add new candles (dedup by date)
    const existingDates = new Set(existingBuffer.map((c) => c.date.getTime()));
    const uniqueNewCandles = newCandles.filter(
      (c) => !existingDates.has(c.date.getTime()),
    );
    const fullBuffer = [...existingBuffer, ...uniqueNewCandles];

    // Trim buffer to required size
    const buffer =
      fullBuffer.length > requiredBufferSize
        ? fullBuffer.slice(fullBuffer.length - requiredBufferSize)
        : fullBuffer;

    // 4. Generate signals on the full buffer
    const allSignals = this.signalGenerator.generateSignals(buffer, config);

    // 5. Filter to only new signals (after last processed date)
    const lastProcessedTime = state.lastProcessedCandleDate
      ? new Date(state.lastProcessedCandleDate).getTime()
      : 0;
    const newSignals = allSignals.filter(
      (s) => s.date.getTime() > lastProcessedTime,
    );

    // 6. Get open positions
    const openPositions = await this.prisma.paperPosition.findMany({
      where: { deploymentId, status: 'open' },
    });

    const positionsOpened: string[] = [];
    const positionsClosed: string[] = [];
    let currentBalance = account.balance;

    // 7. Check open positions for TP/SL exits against new candles
    const newCandlesSorted = uniqueNewCandles.sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );

    for (const position of openPositions) {
      for (const candle of newCandlesSorted) {
        const exit = this.checkPositionExit(position, candle, config);
        if (exit) {
          const closed = await this.closePosition(
            position.id,
            exit.exitPrice,
            exit.exitReason,
            candle.date,
          );
          positionsClosed.push(closed.id);
          currentBalance += closed.profitLoss ?? 0;
          break; // Position is closed, move to next
        }
      }
    }

    // Also check for signal-based exits: if new signal opposes an open position
    for (const signal of newSignals) {
      const remainingOpen = await this.prisma.paperPosition.findMany({
        where: { deploymentId, status: 'open' },
      });
      for (const pos of remainingOpen) {
        if (pos.side !== signal.direction) {
          // Opposite signal — close position
          const closed = await this.closePosition(
            pos.id,
            signal.price,
            'signal',
            signal.date,
          );
          positionsClosed.push(closed.id);
          currentBalance += closed.profitLoss ?? 0;
        }
      }
    }

    // 8. Open new positions from new signals
    const currentOpenCount = await this.prisma.paperPosition.count({
      where: { deploymentId, status: 'open' },
    });

    for (const signal of newSignals) {
      if (currentOpenCount + positionsOpened.length >= config.maxOpenPositions) {
        break;
      }

      // Don't open if there's already an open position in the same direction
      const existingInDirection = await this.prisma.paperPosition.findFirst({
        where: { deploymentId, status: 'open', side: signal.direction },
      });
      if (existingInDirection) continue;

      const pipSize = this.getPipSize(config.pair);
      const positionData: PaperPositionData = {
        pair: config.pair,
        side: signal.direction,
        entryPrice: signal.price,
        lotSize: config.lotSize,
        signalReason: signal.reason,
      };

      if (config.takeProfit) {
        positionData.takeProfitPrice =
          signal.direction === 'buy'
            ? signal.price + config.takeProfit * pipSize
            : signal.price - config.takeProfit * pipSize;
      }
      if (config.stopLoss) {
        positionData.stopLossPrice =
          signal.direction === 'buy'
            ? signal.price - config.stopLoss * pipSize
            : signal.price + config.stopLoss * pipSize;
      }

      const pos = await this.openPosition(
        account.id,
        deploymentId,
        positionData,
      );
      positionsOpened.push(pos.id);
    }

    // 9. Calculate unrealized P&L for remaining open positions
    const stillOpen = await this.prisma.paperPosition.findMany({
      where: { deploymentId, status: 'open' },
    });

    const currentPrice =
      buffer.length > 0 ? buffer[buffer.length - 1].close : 0;
    const unrealizedPnl = this.calculateUnrealizedPnl(
      stillOpen,
      currentPrice,
      config.pair,
      config.lotSize,
    );

    const equity = currentBalance + unrealizedPnl;
    const realizedPnl = currentBalance - account.initialBalance;

    // 10. Update account
    await this.prisma.paperAccount.update({
      where: { id: account.id },
      data: {
        balance: currentBalance,
        equity,
        unrealizedPnl,
        realizedPnl,
        totalTrades:
          account.totalTrades + positionsClosed.length,
        winningTrades:
          account.winningTrades +
          (await this.countWinningFromClosed(positionsClosed)),
        losingTrades:
          account.losingTrades +
          positionsClosed.length -
          (await this.countWinningFromClosed(positionsClosed)),
      },
    });

    // 10b. Check alerts
    if (this.alertsService) {
      try {
        const initialBalance = account.initialBalance;
        const drawdownPct = initialBalance > 0
          ? ((initialBalance - Math.min(currentBalance, equity)) / initialBalance) * 100
          : 0;
        await this.alertsService.checkAlerts(deploymentId, {
          currentDrawdown: drawdownPct,
          dailyPnl: realizedPnl,
          consecutiveWins: 0,
          consecutiveLosses: 0,
          riskExposure: unrealizedPnl,
          equity,
        });
      } catch {
        // Alert checking should never break the tick loop
      }
    }

    // 11. Record equity point
    await this.recordEquityPoint(account.id, currentBalance, equity, unrealizedPnl);

    // 12. Update state and heartbeat
    const lastCandle = buffer[buffer.length - 1];
    state.lastProcessedCandleDate = lastCandle
      ? lastCandle.date.toISOString()
      : state.lastProcessedCandleDate;
    state.candleBuffer = buffer.map((c) => ({
      ...c,
      date: c.date instanceof Date ? c.date : new Date(c.date),
    }));
    state.tickCount++;

    await this.saveState(deploymentId, state);
    await this.updateHeartbeat(deploymentId);

    this.logger.log(
      `Tick #${state.tickCount} for ${deploymentId}: ` +
        `${newSignals.length} signals, ${positionsOpened.length} opened, ` +
        `${positionsClosed.length} closed, balance=$${currentBalance.toFixed(2)}, ` +
        `equity=$${equity.toFixed(2)}`,
    );

    return {
      newSignals,
      positionsOpened,
      positionsClosed,
      balance: currentBalance,
      equity,
      unrealizedPnl,
      realizedPnl,
      openPositionCount: stillOpen.length,
    };
  }

  async closeAllPositions(deploymentId: string): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: true,
        paperAccount: true,
      },
    });

    if (!deployment?.paperAccount) return;

    const config = this.extractConfig(deployment);
    const openPositions = await this.prisma.paperPosition.findMany({
      where: { deploymentId, status: 'open' },
    });

    if (openPositions.length === 0) return;

    // Fetch latest price
    const candles = await this.marketData.getCandles(
      config.pair,
      config.timeframe,
      new Date(Date.now() - 24 * 60 * 60 * 1000),
      new Date(),
    );

    const currentPrice =
      candles.length > 0 ? candles[candles.length - 1].close : 0;

    let balanceDelta = 0;
    let wins = 0;
    const now = new Date();

    for (const pos of openPositions) {
      const closed = await this.closePosition(
        pos.id,
        currentPrice,
        'manual',
        now,
      );
      balanceDelta += closed.profitLoss ?? 0;
      if ((closed.profitLoss ?? 0) > 0) wins++;
    }

    // Update account
    const account = deployment.paperAccount;
    const newBalance = account.balance + balanceDelta;
    await this.prisma.paperAccount.update({
      where: { id: account.id },
      data: {
        balance: newBalance,
        equity: newBalance,
        unrealizedPnl: 0,
        realizedPnl: newBalance - account.initialBalance,
        totalTrades: account.totalTrades + openPositions.length,
        winningTrades: account.winningTrades + wins,
        losingTrades:
          account.losingTrades + openPositions.length - wins,
      },
    });

    this.logger.log(
      `Closed all ${openPositions.length} positions for deployment ${deploymentId}`,
    );
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────────

  private extractConfig(deployment: {
    config: unknown;
    strategyVersion?: { config: unknown } | null;
  }): PaperTradingConfig {
    const deployConfig = (deployment.config ?? {}) as Record<string, unknown>;
    const versionConfig = (deployment.strategyVersion?.config ?? {}) as Record<
      string,
      unknown
    >;
    const merged = { ...versionConfig, ...deployConfig };

    return {
      pair: String(merged.pair ?? 'EURUSD'),
      timeframe: String(merged.timeframe ?? 'H1'),
      strategyType:
        (merged.strategyType as PaperTradingConfig['strategyType']) ??
        'sma_crossover',
      lotSize: Number(merged.lotSize ?? 0.01),
      takeProfit: merged.takeProfit ? Number(merged.takeProfit) : undefined,
      stopLoss: merged.stopLoss ? Number(merged.stopLoss) : undefined,
      fastPeriod: merged.fastPeriod ? Number(merged.fastPeriod) : undefined,
      slowPeriod: merged.slowPeriod ? Number(merged.slowPeriod) : undefined,
      rsiPeriod: merged.rsiPeriod ? Number(merged.rsiPeriod) : undefined,
      rsiOverbought: merged.rsiOverbought
        ? Number(merged.rsiOverbought)
        : undefined,
      rsiOversold: merged.rsiOversold
        ? Number(merged.rsiOversold)
        : undefined,
      lookbackPeriod: merged.lookbackPeriod
        ? Number(merged.lookbackPeriod)
        : undefined,
      initialBalance: Number(merged.initialBalance ?? 10000),
      tickIntervalMs: Number(merged.tickIntervalMs ?? 60000),
      maxOpenPositions: Number(merged.maxOpenPositions ?? 1),
    };
  }

  private getState(deployment: { state: unknown }): PaperTradingState {
    const raw = (deployment.state ?? {}) as Record<string, unknown>;
    return {
      lastProcessedCandleDate:
        (raw.lastProcessedCandleDate as string) ?? null,
      candleBuffer: (raw.candleBuffer as Candle[]) ?? [],
      tickCount: (raw.tickCount as number) ?? 0,
    };
  }

  private async saveState(
    deploymentId: string,
    state: PaperTradingState,
  ): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { state: JSON.parse(JSON.stringify(state)) },
    });
  }

  private async updateHeartbeat(deploymentId: string): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { lastHeartbeat: new Date() },
    });
  }

  private checkPositionExit(
    position: { side: string; takeProfitPrice: number | null; stopLossPrice: number | null },
    candle: Candle,
    _config: PaperTradingConfig,
  ): { exitPrice: number; exitReason: string } | null {
    const { side, takeProfitPrice, stopLossPrice } = position;

    // Check SL first (worst-case priority)
    if (stopLossPrice !== null) {
      if (side === 'buy' && candle.low <= stopLossPrice) {
        return { exitPrice: stopLossPrice, exitReason: 'sl' };
      }
      if (side === 'sell' && candle.high >= stopLossPrice) {
        return { exitPrice: stopLossPrice, exitReason: 'sl' };
      }
    }

    // Check TP
    if (takeProfitPrice !== null) {
      if (side === 'buy' && candle.high >= takeProfitPrice) {
        return { exitPrice: takeProfitPrice, exitReason: 'tp' };
      }
      if (side === 'sell' && candle.low <= takeProfitPrice) {
        return { exitPrice: takeProfitPrice, exitReason: 'tp' };
      }
    }

    return null;
  }

  private async openPosition(
    accountId: string,
    deploymentId: string,
    data: PaperPositionData,
  ) {
    return this.prisma.paperPosition.create({
      data: {
        accountId,
        deploymentId,
        pair: data.pair,
        side: data.side,
        entryPrice: data.entryPrice,
        lotSize: data.lotSize,
        takeProfitPrice: data.takeProfitPrice,
        stopLossPrice: data.stopLossPrice,
        signalReason: data.signalReason,
        status: 'open',
      },
    });
  }

  private async closePosition(
    positionId: string,
    exitPrice: number,
    exitReason: string,
    closedAt: Date,
  ) {
    const position = await this.prisma.paperPosition.findUniqueOrThrow({
      where: { id: positionId },
    });

    const pipSize = this.getPipSize(position.pair);
    const rawPips =
      position.side === 'buy'
        ? (exitPrice - position.entryPrice) / pipSize
        : (position.entryPrice - exitPrice) / pipSize;
    const pips = parseFloat(rawPips.toFixed(1));

    const pipValue = this.getPipValue(position.pair, position.lotSize);
    const profitLoss = parseFloat((pips * pipValue).toFixed(2));

    return this.prisma.paperPosition.update({
      where: { id: positionId },
      data: {
        exitPrice,
        exitReason,
        pips,
        profitLoss,
        status: 'closed',
        closedAt,
      },
    });
  }

  private calculateUnrealizedPnl(
    openPositions: Array<{
      side: string;
      entryPrice: number;
      pair: string;
      lotSize: number;
    }>,
    currentPrice: number,
    pair: string,
    lotSize: number,
  ): number {
    let total = 0;
    const pipSize = this.getPipSize(pair);
    const pipValue = this.getPipValue(pair, lotSize);

    for (const pos of openPositions) {
      const rawPips =
        pos.side === 'buy'
          ? (currentPrice - pos.entryPrice) / pipSize
          : (pos.entryPrice - currentPrice) / pipSize;
      total += rawPips * pipValue;
    }

    return parseFloat(total.toFixed(2));
  }

  private async countWinningFromClosed(
    positionIds: string[],
  ): Promise<number> {
    if (positionIds.length === 0) return 0;
    const positions = await this.prisma.paperPosition.findMany({
      where: { id: { in: positionIds } },
      select: { profitLoss: true },
    });
    return positions.filter((p) => (p.profitLoss ?? 0) > 0).length;
  }

  private async recordEquityPoint(
    accountId: string,
    balance: number,
    equity: number,
    unrealizedPnl: number,
  ): Promise<void> {
    await this.prisma.paperEquityPoint.create({
      data: { accountId, balance, equity, unrealizedPnl },
    });
  }

  private getRequiredBufferSize(config: PaperTradingConfig): number {
    const periods = [
      config.slowPeriod ?? 20,
      config.fastPeriod ?? 10,
      config.rsiPeriod ?? 14,
      config.lookbackPeriod ?? 20,
    ];
    return Math.max(...periods) + 20; // Extra buffer for indicator warmup
  }

  private getPipSize(pair: string): number {
    return PIP_SIZES[pair] ?? DEFAULT_PIP_SIZE;
  }

  private getPipValue(pair: string, lotSize: number): number {
    const pipSize = this.getPipSize(pair);
    const units = lotSize * 100_000;

    if (pair === 'XAUUSD') {
      return units * 0.1 * 0.01;
    }
    return units * pipSize;
  }
}
