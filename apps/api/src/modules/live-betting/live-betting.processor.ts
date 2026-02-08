import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import {
  liveBettingQueue,
  shutdownLiveBettingQueue,
} from './live-betting.queue';
import { LiveBettingEngineService } from './live-betting-engine.service';
import { BookmakerFactoryService } from './bookmaker-factory.service';
import { BettingRiskControlsService } from './betting-risk-controls.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { publishNotification } from '../notifications/notifications.bus';

// Manual service instantiation (outside NestJS DI)
const prisma = new PrismaClient() as unknown as PrismaService;

const bookmakerFactory = new BookmakerFactoryService();
const riskControls = new BettingRiskControlsService();
const alertsService = new AlertsService(prisma);

const engine = new LiveBettingEngineService(
  prisma,
  bookmakerFactory,
  riskControls,
  alertsService,
);

export const liveBettingWorker = new Worker(
  'live-betting',
  async (job) => {
    const { deploymentId } = job.data;

    try {
      const result = await engine.processTick(deploymentId);

      if (result) {
        if (result.newBets.length > 0) {
          await publishNotification('live-betting:bet:placed', {
            deploymentId,
            betIds: result.newBets,
          });
        }
        if (result.settledBets.length > 0) {
          await publishNotification('live-betting:bet:settled', {
            deploymentId,
            betIds: result.settledBets,
          });
        }

        if (result.halted) {
          await publishNotification('live-betting:halted', {
            deploymentId,
            reason: result.haltReason,
            bankroll: result.bankroll,
          });
        }

        await publishNotification('live-betting:tick', {
          deploymentId,
          bankroll: result.bankroll,
          exposure: result.exposure,
          unrealizedPnl: result.unrealizedPnl,
          realizedPnl: result.realizedPnl,
          dailyPnl: result.dailyPnl,
          drawdownPct: result.drawdownPct,
          openBetCount: result.openBetCount,
          halted: result.halted,
          haltReason: result.haltReason,
          tickTimestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(
        `[Live Betting Worker] Tick failed for ${deploymentId}: ${error}`,
      );
    }
  },
  {
    connection: liveBettingQueue.opts.connection,
    concurrency: 3,
  },
);

liveBettingWorker.on('failed', (job, error) => {
  console.error(`[Live Betting Worker] Job failed: ${error.message}`);
});

liveBettingWorker.on('error', (error) => {
  console.error(`[Live Betting Worker] Worker error: ${error.message}`);
});

export async function shutdownLiveBettingWorker(): Promise<void> {
  await liveBettingWorker.close();
  await shutdownLiveBettingQueue();
  await (prisma as unknown as PrismaClient).$disconnect();
}
