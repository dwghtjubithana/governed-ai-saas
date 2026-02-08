import { Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { AlertsService, AlertMetrics } from '../alerts/alerts.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from '../backtest/signal-generator.service';
import type { BacktestConfig } from '../backtest/backtest.types';
import type { Candle } from '../market-data/market-data.types';
import { ConnectorFactoryService } from './connector-factory.service';
import { RiskControlsService } from './risk-controls.service';
import type { TradingConnector } from './connectors/trading-connector.interface';
import type {
  LiveTradingConfig,
  LiveTradingState,
  LiveTickResult,
  ConnectorCredentials,
  RiskControls,
  LivePositionData,
} from './live-trading.types';

/** Standard pip sizes per pair (matches paper trading) */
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
export class LiveTradingEngineService {
  private readonly logger = new Logger(LiveTradingEngineService.name);
  private connectorCache = new Map<string, TradingConnector>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly marketData: MarketDataService,
    private readonly signalGenerator: SignalGeneratorService,
    private readonly connectorFactory: ConnectorFactoryService,
    private readonly riskControls: RiskControlsService,
    @Optional() @Inject(AlertsService)
    private readonly alertsService?: AlertsService,
  ) {}

  /**
   * Initialize a live account for a deployment.
   * Creates LiveAccount record and syncs initial state from broker.
   */
  async initializeAccount(
    deploymentId: string,
    config: LiveTradingConfig,
  ): Promise<void> {
    // Create and connect to broker
    const connector = await this.getOrCreateConnector(
      deploymentId,
      config.connector,
    );

    // Get account info from broker
    const brokerInfo = await connector.getAccountInfo();

    // Create live account record
    await this.prisma.liveAccount.create({
      data: {
        deploymentId,
        connectorType: config.connector.type,
        brokerAccountId: config.connector.metaApiAccountId ?? null,
        initialBalance: brokerInfo.balance,
        balance: brokerInfo.balance,
        equity: brokerInfo.equity,
        margin: brokerInfo.margin,
        freeMargin: brokerInfo.freeMargin,
        marginLevel: brokerInfo.marginLevel ?? null,
        peakEquity: brokerInfo.equity,
        dailyPnlResetAt: new Date(),
      },
    });

    this.logger.log(
      `Initialized live account for deployment ${deploymentId} with balance $${brokerInfo.balance}`,
    );
  }

  /**
   * Process a single tick for a live deployment.
   * This is the main execution loop called by the BullMQ worker.
   */
  async processTick(deploymentId: string): Promise<LiveTickResult | null> {
    // 1. Load deployment with relations
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: {
        strategyVersion: { include: { strategy: true } },
        liveAccount: true,
      },
    });

    if (!deployment) {
      this.logger.warn(`Deployment ${deploymentId} not found`);
      return null;
    }

    if (deployment.status !== 'running') {
      return null;
    }

    if (!deployment.liveAccount) {
      this.logger.warn(`No live account for deployment ${deploymentId}`);
      return null;
    }

    const account = deployment.liveAccount;
    const config = this.extractConfig(deployment);
    const state = this.getState(deployment);

    // 2. Check if daily P&L needs reset
    if (this.riskControls.shouldResetDailyPnl(account)) {
      await this.prisma.liveAccount.update({
        where: { id: account.id },
        data: {
          dailyPnl: 0,
          dailyPnlResetAt: new Date(),
        },
      });
      account.dailyPnl = 0;
    }

    // 3. Check risk controls BEFORE doing anything
    const riskCheck = this.riskControls.checkRiskLimits(
      account,
      config.riskControls,
    );

    if (!riskCheck.ok) {
      // Risk limit breached - halt trading
      this.logger.warn(
        `Risk limit breached for deployment ${deploymentId}: ${riskCheck.reason}`,
      );
      await this.haltDeployment(deploymentId, riskCheck.reason!, riskCheck.details);
      return {
        newSignals: [],
        positionsOpened: [],
        positionsClosed: [],
        balance: account.balance,
        equity: account.equity,
        margin: account.margin,
        unrealizedPnl: account.unrealizedPnl,
        realizedPnl: account.realizedPnl,
        dailyPnl: account.dailyPnl,
        drawdownPct: this.riskControls.calculateDrawdownPct(
          account.equity,
          account.peakEquity,
        ),
        openPositionCount: 0,
        halted: true,
        haltReason: riskCheck.reason,
      };
    }

    // 4. Get or create connector
    const connector = await this.getOrCreateConnector(
      deploymentId,
      config.connector,
    );

    // 5. Sync account state from broker
    const brokerInfo = await connector.getAccountInfo();
    const brokerPositions = await connector.getOpenPositions();

    // Update local account state from broker
    const updatedAccount = await this.prisma.liveAccount.update({
      where: { id: account.id },
      data: {
        balance: brokerInfo.balance,
        equity: brokerInfo.equity,
        margin: brokerInfo.margin,
        freeMargin: brokerInfo.freeMargin,
        marginLevel: brokerInfo.marginLevel ?? null,
        unrealizedPnl: brokerInfo.equity - brokerInfo.balance,
        peakEquity: Math.max(account.peakEquity, brokerInfo.equity),
        lastSyncAt: new Date(),
      },
    });

    // 6. Fetch new candles since last processed date
    const since = state.lastProcessedCandleDate
      ? new Date(state.lastProcessedCandleDate)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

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
      return this.buildTickResult(
        updatedAccount,
        [],
        [],
        [],
        brokerPositions.length,
      );
    }

    // 7. Update candle buffer with new data
    const requiredBufferSize = this.getRequiredBufferSize(config);
    const existingBuffer = state.candleBuffer.map((c) => ({
      ...c,
      date: new Date(c.date),
    }));

    const existingDates = new Set(existingBuffer.map((c) => c.date.getTime()));
    const uniqueNewCandles = newCandles.filter(
      (c) => !existingDates.has(c.date.getTime()),
    );
    const fullBuffer = [...existingBuffer, ...uniqueNewCandles];

    const buffer =
      fullBuffer.length > requiredBufferSize
        ? fullBuffer.slice(fullBuffer.length - requiredBufferSize)
        : fullBuffer;

    // 8. Generate signals on the full buffer
    const allSignals = this.signalGenerator.generateSignals(buffer, config);

    // 9. Filter to only new signals
    const lastProcessedTime = state.lastProcessedCandleDate
      ? new Date(state.lastProcessedCandleDate).getTime()
      : 0;
    const newSignals = allSignals.filter(
      (s) => s.date.getTime() > lastProcessedTime,
    );

    // 10. Sync positions from broker to local DB
    await this.syncPositionsFromBroker(deploymentId, account.id, brokerPositions);

    const positionsOpened: string[] = [];
    const positionsClosed: string[] = [];

    // 11. Check for signal-based position actions
    for (const signal of newSignals) {
      // Check if we should close an opposite position
      const oppositePositions = await this.prisma.livePosition.findMany({
        where: {
          deploymentId,
          status: 'open',
          side: signal.direction === 'buy' ? 'sell' : 'buy',
        },
      });

      for (const pos of oppositePositions) {
        if (pos.brokerTicket) {
          const closeResult = await connector.closePosition(pos.brokerTicket);
          if (closeResult.success) {
            const closedPos = await this.closeLocalPosition(
              pos.id,
              closeResult.closePrice ?? signal.price,
              closeResult.profit ?? 0,
              'signal',
              signal.date,
            );
            positionsClosed.push(closedPos.id);
          }
        }
      }

      // Check if we can open a new position
      const currentOpenCount = brokerPositions.length;
      if (
        !this.riskControls.canOpenPosition(
          currentOpenCount + positionsOpened.length,
          config.riskControls,
        )
      ) {
        continue;
      }

      // Check if we already have a position in this direction
      const sameDirectionPos = await this.prisma.livePosition.findFirst({
        where: {
          deploymentId,
          status: 'open',
          side: signal.direction,
        },
      });

      if (sameDirectionPos) {
        continue;
      }

      // Open new position via broker
      const pipSize = this.getPipSize(config.pair);
      const tpPips = config.takeProfitPips ?? 50;
      const slPips = config.stopLossPips ?? 30;

      let tp: number, sl: number;
      if (signal.direction === 'buy') {
        tp = signal.price + tpPips * pipSize;
        sl = signal.price - slPips * pipSize;
      } else {
        tp = signal.price - tpPips * pipSize;
        sl = signal.price + slPips * pipSize;
      }

      const orderResult = await connector.openPosition({
        symbol: config.pair,
        side: signal.direction,
        volume: config.lotSize,
        takeProfit: tp,
        stopLoss: sl,
        comment: `Signal: ${signal.reason}`,
      });

      if (orderResult.success && orderResult.ticket) {
        const posData: LivePositionData = {
          pair: config.pair,
          side: signal.direction,
          entryPrice: orderResult.openPrice ?? signal.price,
          lotSize: config.lotSize,
          takeProfitPrice: tp,
          stopLossPrice: sl,
          signalReason: signal.reason,
          brokerTicket: orderResult.ticket,
        };

        const opened = await this.openLocalPosition(
          deploymentId,
          account.id,
          posData,
        );
        positionsOpened.push(opened.id);
      }
    }

    // 12. Update state with latest candle date
    const latestCandleDate =
      newCandles[newCandles.length - 1]?.date ?? state.lastProcessedCandleDate;
    state.lastProcessedCandleDate = latestCandleDate
      ? new Date(latestCandleDate).toISOString()
      : null;
    state.candleBuffer = buffer;
    state.tickCount++;

    await this.saveState(deploymentId, state);
    await this.updateHeartbeat(deploymentId);

    // 13. Record equity point
    await this.recordEquityPoint(account.id, updatedAccount);

    // 14. Update daily P&L with any realized profits from closed positions
    if (positionsClosed.length > 0) {
      const closedPositions = await this.prisma.livePosition.findMany({
        where: { id: { in: positionsClosed } },
      });
      const totalProfit = closedPositions.reduce(
        (sum, p) => sum + (p.profitLoss ?? 0),
        0,
      );
      await this.prisma.liveAccount.update({
        where: { id: account.id },
        data: {
          dailyPnl: { increment: totalProfit },
          realizedPnl: { increment: totalProfit },
        },
      });
    }

    // 14b. Check alerts
    if (this.alertsService) {
      try {
        await this.alertsService.checkAlerts(deploymentId, {
          currentDrawdown: updatedAccount.peakEquity > 0
            ? ((updatedAccount.peakEquity - updatedAccount.equity) / updatedAccount.peakEquity) * 100
            : 0,
          dailyPnl: updatedAccount.dailyPnl,
          consecutiveWins: 0,
          consecutiveLosses: 0,
          riskExposure: updatedAccount.unrealizedPnl,
          equity: updatedAccount.equity,
        });
      } catch {
        // Alert checking should never break the tick loop
      }
    }

    // Re-fetch updated account for accurate results
    const finalAccount = await this.prisma.liveAccount.findUnique({
      where: { id: account.id },
    });

    return this.buildTickResult(
      finalAccount!,
      newSignals,
      positionsOpened,
      positionsClosed,
      brokerPositions.length,
    );
  }

  /**
   * Close all open positions for a deployment.
   * Called when deployment is stopped or halted.
   */
  async closeAllPositions(
    deploymentId: string,
    reason: string = 'manual',
  ): Promise<void> {
    const deployment = await this.prisma.strategyDeployment.findUnique({
      where: { id: deploymentId },
      include: { liveAccount: true },
    });

    if (!deployment?.liveAccount) {
      return;
    }

    const config = this.extractConfig(deployment);
    const connector = await this.getOrCreateConnector(
      deploymentId,
      config.connector,
    );

    // Get open positions from broker
    const brokerPositions = await connector.getOpenPositions();

    // Close each position
    for (const pos of brokerPositions) {
      const closeResult = await connector.closePosition(pos.ticket);
      if (closeResult.success) {
        // Update local position record if exists
        const localPos = await this.prisma.livePosition.findFirst({
          where: { deploymentId, brokerTicket: pos.ticket, status: 'open' },
        });
        if (localPos) {
          await this.closeLocalPosition(
            localPos.id,
            closeResult.closePrice ?? pos.currentPrice,
            closeResult.profit ?? pos.profit,
            reason,
            new Date(),
          );
        }
      }
    }

    // Disconnect connector
    await this.disconnectConnector(deploymentId);
  }

  /**
   * Halt a deployment due to risk breach.
   */
  private async haltDeployment(
    deploymentId: string,
    reason: string,
    details?: string,
  ): Promise<void> {
    // Close all positions
    await this.closeAllPositions(deploymentId, 'risk_halt');

    // Update deployment status
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: {
        status: 'failed',
        stoppedAt: new Date(),
        state: {
          haltReason: reason,
          haltDetails: details,
          haltedAt: new Date().toISOString(),
        },
      },
    });

    this.logger.warn(`Deployment ${deploymentId} halted: ${reason} - ${details}`);
  }

  // ─── Helper Methods ─────────────────────────────────────────────────────────

  private async getOrCreateConnector(
    deploymentId: string,
    credentials: ConnectorCredentials,
  ): Promise<TradingConnector> {
    let connector = this.connectorCache.get(deploymentId);
    if (!connector) {
      connector = this.connectorFactory.createConnector(credentials);
      await connector.connect();
      this.connectorCache.set(deploymentId, connector);
    }
    return connector;
  }

  private async disconnectConnector(deploymentId: string): Promise<void> {
    const connector = this.connectorCache.get(deploymentId);
    if (connector) {
      await connector.disconnect();
      this.connectorCache.delete(deploymentId);
    }
  }

  private async syncPositionsFromBroker(
    deploymentId: string,
    accountId: string,
    brokerPositions: Array<{
      ticket: string;
      symbol: string;
      side: 'buy' | 'sell';
      volume: number;
      openPrice: number;
      currentPrice: number;
      takeProfit?: number;
      stopLoss?: number;
      profit: number;
      commission?: number;
      swap?: number;
      openTime: Date;
    }>,
  ): Promise<void> {
    for (const pos of brokerPositions) {
      // Check if we already track this position
      const existing = await this.prisma.livePosition.findFirst({
        where: { deploymentId, brokerTicket: pos.ticket, status: 'open' },
      });

      if (existing) {
        // Update current price and profit
        await this.prisma.livePosition.update({
          where: { id: existing.id },
          data: {
            currentPrice: pos.currentPrice,
            profitLoss: pos.profit,
            commission: pos.commission,
            swap: pos.swap,
          },
        });
      }
      // Note: We don't create positions from broker that we didn't open
      // This keeps our tracking clean and only tracks positions we opened
    }

    // Mark local positions as closed if they no longer exist on broker
    const brokerTickets = new Set(brokerPositions.map((p) => p.ticket));
    const localOpenPositions = await this.prisma.livePosition.findMany({
      where: { deploymentId, status: 'open', brokerTicket: { not: null } },
    });

    for (const local of localOpenPositions) {
      if (local.brokerTicket && !brokerTickets.has(local.brokerTicket)) {
        // Position was closed outside our system (manually or by broker)
        await this.prisma.livePosition.update({
          where: { id: local.id },
          data: {
            status: 'closed',
            exitReason: 'external',
            closedAt: new Date(),
          },
        });
      }
    }
  }

  private async openLocalPosition(
    deploymentId: string,
    accountId: string,
    data: LivePositionData,
  ) {
    return this.prisma.livePosition.create({
      data: {
        accountId,
        deploymentId,
        brokerTicket: data.brokerTicket,
        pair: data.pair,
        side: data.side,
        status: 'open',
        entryPrice: data.entryPrice,
        lotSize: data.lotSize,
        takeProfitPrice: data.takeProfitPrice,
        stopLossPrice: data.stopLossPrice,
        signalReason: data.signalReason,
      },
    });
  }

  private async closeLocalPosition(
    positionId: string,
    exitPrice: number,
    profit: number,
    exitReason: string,
    closedAt: Date,
  ) {
    const position = await this.prisma.livePosition.findUnique({
      where: { id: positionId },
    });

    if (!position) {
      throw new Error(`Position ${positionId} not found`);
    }

    const pipSize = this.getPipSize(position.pair);
    const pips =
      position.side === 'buy'
        ? (exitPrice - position.entryPrice) / pipSize
        : (position.entryPrice - exitPrice) / pipSize;

    return this.prisma.livePosition.update({
      where: { id: positionId },
      data: {
        status: 'closed',
        exitPrice,
        currentPrice: exitPrice,
        pips,
        profitLoss: profit,
        exitReason,
        closedAt,
      },
    });
  }

  private async recordEquityPoint(
    accountId: string,
    account: {
      balance: number;
      equity: number;
      margin: number;
      unrealizedPnl: number;
      dailyPnl: number;
      peakEquity: number;
    },
  ): Promise<void> {
    const drawdownPct = this.riskControls.calculateDrawdownPct(
      account.equity,
      account.peakEquity,
    );

    await this.prisma.liveEquityPoint.create({
      data: {
        accountId,
        balance: account.balance,
        equity: account.equity,
        margin: account.margin,
        unrealizedPnl: account.unrealizedPnl,
        dailyPnl: account.dailyPnl,
        drawdownPct,
      },
    });
  }

  private buildTickResult(
    account: {
      balance: number;
      equity: number;
      margin: number;
      unrealizedPnl: number;
      realizedPnl: number;
      dailyPnl: number;
      peakEquity: number;
    },
    newSignals: Array<{ date: Date; direction: string; price: number; reason: string }>,
    positionsOpened: string[],
    positionsClosed: string[],
    openPositionCount: number,
  ): LiveTickResult {
    return {
      newSignals: newSignals.map((s) => ({
        date: s.date,
        direction: s.direction as 'buy' | 'sell',
        price: s.price,
        reason: s.reason,
      })),
      positionsOpened,
      positionsClosed,
      balance: account.balance,
      equity: account.equity,
      margin: account.margin,
      unrealizedPnl: account.unrealizedPnl,
      realizedPnl: account.realizedPnl,
      dailyPnl: account.dailyPnl,
      drawdownPct: this.riskControls.calculateDrawdownPct(
        account.equity,
        account.peakEquity,
      ),
      openPositionCount,
      halted: false,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private extractConfig(deployment: any): LiveTradingConfig {
    const versionConfig = deployment.strategyVersion?.config ?? {};
    const deployConfig = deployment.config ?? {};
    const merged = { ...versionConfig, ...deployConfig };

    return {
      pair: String(merged.pair ?? 'EURUSD'),
      timeframe: String(merged.timeframe ?? 'H1'),
      strategyType:
        (merged.strategyType as LiveTradingConfig['strategyType']) ??
        'sma_crossover',
      lotSize: Number(merged.lotSize ?? 0.01),
      takeProfitPips: merged.takeProfitPips
        ? Number(merged.takeProfitPips)
        : undefined,
      stopLossPips: merged.stopLossPips ? Number(merged.stopLossPips) : undefined,
      tickIntervalMs: Number(merged.tickIntervalMs ?? 60000),
      connector: merged.connector ?? {
        type: 'metaapi',
        metaApiToken: '',
        metaApiAccountId: '',
      },
      riskControls: merged.riskControls ?? {
        maxDailyLossPercent: 5,
        maxDrawdownPercent: 10,
        maxOpenPositions: 3,
      },
      fastPeriod: merged.fastPeriod ? Number(merged.fastPeriod) : undefined,
      slowPeriod: merged.slowPeriod ? Number(merged.slowPeriod) : undefined,
      rsiPeriod: merged.rsiPeriod ? Number(merged.rsiPeriod) : undefined,
      rsiOverbought: merged.rsiOverbought
        ? Number(merged.rsiOverbought)
        : undefined,
      rsiOversold: merged.rsiOversold ? Number(merged.rsiOversold) : undefined,
      lookbackPeriod: merged.lookbackPeriod
        ? Number(merged.lookbackPeriod)
        : undefined,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private getState(deployment: any): LiveTradingState {
    const state = deployment.state ?? {};
    return {
      lastProcessedCandleDate: state.lastProcessedCandleDate ?? null,
      candleBuffer: (state.candleBuffer ?? []) as Candle[],
      tickCount: state.tickCount ?? 0,
      haltReason: state.haltReason,
    };
  }

  private async saveState(
    deploymentId: string,
    state: LiveTradingState,
  ): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: {
        state: JSON.parse(JSON.stringify(state)),
      },
    });
  }

  private async updateHeartbeat(deploymentId: string): Promise<void> {
    await this.prisma.strategyDeployment.update({
      where: { id: deploymentId },
      data: { lastHeartbeat: new Date() },
    });
  }

  private getRequiredBufferSize(config: BacktestConfig): number {
    const periods = [
      config.slowPeriod ?? 20,
      config.fastPeriod ?? 10,
      config.rsiPeriod ?? 14,
      config.lookbackPeriod ?? 20,
    ];
    return Math.max(...periods) + 20;
  }

  private getPipSize(pair: string): number {
    return PIP_SIZES[pair.toUpperCase()] ?? DEFAULT_PIP_SIZE;
  }
}
