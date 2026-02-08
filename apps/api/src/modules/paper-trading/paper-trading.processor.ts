import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import {
  paperTradingQueue,
  shutdownPaperTradingQueue,
} from './paper-trading.queue';
import { PaperTradingEngineService } from './paper-trading-engine.service';
import { MarketDataService } from '../market-data/market-data.service';
import { SignalGeneratorService } from '../backtest/signal-generator.service';
import { IndicatorsService } from '../backtest/indicators.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { publishNotification } from '../notifications/notifications.bus';

const prisma = new PrismaClient() as unknown as PrismaService;

const marketDataService = new MarketDataService(prisma);
const indicatorsService = new IndicatorsService();
const signalGeneratorService = new SignalGeneratorService(indicatorsService);
const alertsService = new AlertsService(prisma);
const engine = new PaperTradingEngineService(
  prisma,
  marketDataService,
  signalGeneratorService,
  alertsService,
);

export const paperTradingWorker = new Worker(
  'paper-trading',
  async (job) => {
    const { deploymentId } = job.data;

    try {
      const result = await engine.processTick(deploymentId);

      if (result) {
        if (result.positionsOpened.length > 0) {
          await publishNotification('paper:position:opened', {
            deploymentId,
            positionIds: result.positionsOpened,
          });
        }
        if (result.positionsClosed.length > 0) {
          await publishNotification('paper:position:closed', {
            deploymentId,
            positionIds: result.positionsClosed,
          });
        }
        // Always emit tick update
        await publishNotification('paper:tick', {
          deploymentId,
          balance: result.balance,
          equity: result.equity,
          unrealizedPnl: result.unrealizedPnl,
          realizedPnl: result.realizedPnl,
          openPositionCount: result.openPositionCount,
          tickTimestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(
        `[Paper Trading Worker] Tick failed for ${deploymentId}: ${error}`,
      );
      // Do NOT throw — the repeatable job should keep running.
    }
  },
  {
    connection: paperTradingQueue.opts.connection,
    concurrency: 5,
  },
);

paperTradingWorker.on('failed', (job, error) => {
  console.error(
    `[Paper Trading Worker] Job failed: ${error.message}`,
  );
});

export async function shutdownPaperTradingWorker(): Promise<void> {
  await paperTradingWorker.close();
  await shutdownPaperTradingQueue();
  await (prisma as unknown as PrismaClient).$disconnect();
}
