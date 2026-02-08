import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import {
  liveTradingQueue,
  shutdownLiveTradingQueue,
} from './live-trading.queue';
import { LiveTradingEngineService } from './live-trading-engine.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from '../backtest/signal-generator.service';
import { IndicatorsService } from '../backtest/indicators.service';
import { ConnectorFactoryService } from './connector-factory.service';
import { RiskControlsService } from './risk-controls.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { publishNotification } from '../notifications/notifications.bus';

// Manual service instantiation (outside NestJS DI)
const prisma = new PrismaClient() as unknown as PrismaService;

const marketDataService = new MarketDataService(prisma);
const indicatorsService = new IndicatorsService();
const signalGeneratorService = new SignalGeneratorService(indicatorsService);
const connectorFactoryService = new ConnectorFactoryService();
const riskControlsService = new RiskControlsService();
const alertsService = new AlertsService(prisma);

const engine = new LiveTradingEngineService(
  prisma,
  marketDataService,
  signalGeneratorService,
  connectorFactoryService,
  riskControlsService,
  alertsService,
);

/**
 * BullMQ Worker for live trading.
 * Concurrency is set to 3 (lower than paper trading's 5) to respect broker rate limits.
 */
export const liveTradingWorker = new Worker(
  'live-trading',
  async (job) => {
    const { deploymentId } = job.data;

    try {
      const result = await engine.processTick(deploymentId);

      if (result) {
        // Emit position events
        if (result.positionsOpened.length > 0) {
          await publishNotification('live:position:opened', {
            deploymentId,
            positionIds: result.positionsOpened,
          });
        }
        if (result.positionsClosed.length > 0) {
          await publishNotification('live:position:closed', {
            deploymentId,
            positionIds: result.positionsClosed,
          });
        }

        // Emit halt event if trading was stopped
        if (result.halted) {
          await publishNotification('live:halted', {
            deploymentId,
            reason: result.haltReason,
            balance: result.balance,
            equity: result.equity,
          });
        }

        // Always emit tick update
        await publishNotification('live:tick', {
          deploymentId,
          balance: result.balance,
          equity: result.equity,
          margin: result.margin,
          unrealizedPnl: result.unrealizedPnl,
          realizedPnl: result.realizedPnl,
          dailyPnl: result.dailyPnl,
          drawdownPct: result.drawdownPct,
          openPositionCount: result.openPositionCount,
          halted: result.halted,
          haltReason: result.haltReason,
          tickTimestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(
        `[Live Trading Worker] Tick failed for ${deploymentId}: ${error}`,
      );
      // Do NOT throw — the repeatable job should keep running.
      // Only actual risk breaches (handled inside processTick) should stop the deployment.
    }
  },
  {
    connection: liveTradingQueue.opts.connection,
    concurrency: 3, // Lower than paper trading to respect broker rate limits
  },
);

liveTradingWorker.on('failed', (job, error) => {
  console.error(`[Live Trading Worker] Job failed: ${error.message}`);
});

liveTradingWorker.on('error', (error) => {
  console.error(`[Live Trading Worker] Worker error: ${error.message}`);
});

export async function shutdownLiveTradingWorker(): Promise<void> {
  await liveTradingWorker.close();
  await shutdownLiveTradingQueue();
  await (prisma as unknown as PrismaClient).$disconnect();
}
