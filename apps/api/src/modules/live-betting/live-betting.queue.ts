import { Queue } from 'bullmq';
import type { LiveBettingJobPayload } from './live-betting.types';

export const liveBettingQueue = new Queue<LiveBettingJobPayload>(
  'live-betting',
  {
    connection: {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? '6381'),
    },
  },
);

export async function addLiveBettingJob(
  deploymentId: string,
  intervalMs: number,
): Promise<void> {
  await liveBettingQueue.add(
    'live-bet-tick',
    { deploymentId },
    {
      repeat: { every: intervalMs },
      jobId: `live-bet-${deploymentId}`,
    },
  );
}

export async function removeLiveBettingJob(
  deploymentId: string,
): Promise<void> {
  const repeatableJobs = await liveBettingQueue.getRepeatableJobs();
  for (const job of repeatableJobs) {
    if (job.id === `live-bet-${deploymentId}`) {
      await liveBettingQueue.removeRepeatableByKey(job.key);
    }
  }
}

export async function shutdownLiveBettingQueue(): Promise<void> {
  await liveBettingQueue.close();
}
