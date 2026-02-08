import { Queue } from 'bullmq';

const REDIS_HOST = process.env.REDIS_HOST ?? '127.0.0.1';
const REDIS_PORT = Number(process.env.REDIS_PORT ?? 6381);

export const oddsTrackerQueue = new Queue('odds-tracker', {
  connection: { host: REDIS_HOST, port: REDIS_PORT },
  defaultJobOptions: { removeOnComplete: 100, removeOnFail: 50 },
});

export async function scheduleOddsSnapshot(sport: string): Promise<void> {
  await oddsTrackerQueue.add(
    'snapshot',
    { sport },
    {
      repeat: { every: 30 * 60 * 1000 }, // Every 30 minutes
      jobId: `odds-snapshot-${sport}`,
    },
  );
}

export async function shutdownOddsTrackerQueue(): Promise<void> {
  await oddsTrackerQueue.close();
}
