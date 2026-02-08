import { Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { oddsTrackerQueue } from './odds-tracker.queue';
import { OddsTrackerService } from './odds-tracker.service';
import { TheOddsApiProvider } from './providers/the-odds-api.provider';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * BullMQ worker for odds snapshot jobs.
 * Creates its own PrismaClient outside NestJS DI (same pattern as backtest.processor.ts).
 */
const prisma = new PrismaClient() as unknown as PrismaService;
const oddsApiProvider = new TheOddsApiProvider();
const oddsTrackerService = new OddsTrackerService(prisma, oddsApiProvider);

export const oddsTrackerWorker = new Worker(
  'odds-tracker',
  async (job) => {
    const { sport } = job.data;
    console.log(`[Odds Tracker] Snapshotting odds for ${sport}`);
    const count = await oddsTrackerService.snapshotOdds(sport);
    console.log(`[Odds Tracker] Created ${count} snapshots for ${sport}`);
  },
  {
    connection: oddsTrackerQueue.opts.connection,
    concurrency: 1,
  },
);

oddsTrackerWorker.on('failed', (job, error) => {
  console.error(`[Odds Tracker] Job failed: ${error.message}`);
});

export async function shutdownOddsTrackerWorker(): Promise<void> {
  await oddsTrackerWorker.close();
  await (prisma as unknown as PrismaClient).$disconnect();
}
