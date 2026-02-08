import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import {
  paperBettingQueue,
  shutdownPaperBettingQueue,
} from './paper-betting.queue';
import { PaperBettingEngineService } from './paper-betting-engine.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { TheOddsApiProvider } from '../sports-data/providers/the-odds-api.provider';
import { EloModelService } from '../sports-data/models/elo-model.service';
import { PoissonModelService } from '../sports-data/models/poisson-model.service';
import { ValueFinderService } from '../sports-data/models/value-finder.service';
import { SportsDataService } from '../sports-data/sports-data.service';
import { publishNotification } from '../notifications/notifications.bus';

const prisma = new PrismaClient() as unknown as PrismaService;
const alertsService = new AlertsService(prisma);

const oddsApiProvider = new TheOddsApiProvider();
const eloModel = new EloModelService();
const poissonModel = new PoissonModelService();
const valueFinder = new ValueFinderService();
const sportsDataService = new SportsDataService(prisma, oddsApiProvider, eloModel, poissonModel, valueFinder);

const engine = new PaperBettingEngineService(prisma, sportsDataService, alertsService);

export const paperBettingWorker = new Worker(
  'paper-betting',
  async (job) => {
    const { deploymentId } = job.data;

    try {
      const result = await engine.processTick(deploymentId);

      if (result) {
        if (result.newBets.length > 0) {
          await publishNotification('betting:bet:placed', {
            deploymentId,
            betIds: result.newBets,
          });
        }
        if (result.settledBets.length > 0) {
          await publishNotification('betting:bet:settled', {
            deploymentId,
            betIds: result.settledBets,
          });
        }
        await publishNotification('betting:tick', {
          deploymentId,
          bankroll: result.bankroll,
          exposure: result.exposure,
          unrealizedPnl: result.unrealizedPnl,
          realizedPnl: result.realizedPnl,
          dailyPnl: result.dailyPnl,
          openBetCount: result.openBetCount,
          tickTimestamp: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.error(
        `[Paper Betting Worker] Tick failed for ${deploymentId}: ${error}`,
      );
    }
  },
  {
    connection: paperBettingQueue.opts.connection,
    concurrency: 5,
  },
);

paperBettingWorker.on('failed', (job, error) => {
  console.error(
    `[Paper Betting Worker] Job failed: ${error.message}`,
  );
});

export async function shutdownPaperBettingWorker(): Promise<void> {
  await paperBettingWorker.close();
  await shutdownPaperBettingQueue();
  await (prisma as unknown as PrismaClient).$disconnect();
}
