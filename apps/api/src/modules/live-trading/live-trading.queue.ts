import { Queue } from 'bullmq';
import type { LiveTradingJobPayload } from './live-trading.types';

export const liveTradingQueue = new Queue<LiveTradingJobPayload>(
  'live-trading',
  {
    connection: {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? '6381'),
    },
  },
);

export async function addLiveTradingJob(
  deploymentId: string,
  intervalMs: number,
): Promise<void> {
  await liveTradingQueue.add(
    'live-tick',
    { deploymentId },
    {
      repeat: { every: intervalMs },
      jobId: `live-${deploymentId}`,
    },
  );
}

export async function removeLiveTradingJob(
  deploymentId: string,
): Promise<void> {
  const repeatableJobs = await liveTradingQueue.getRepeatableJobs();
  for (const job of repeatableJobs) {
    if (job.id === `live-${deploymentId}`) {
      await liveTradingQueue.removeRepeatableByKey(job.key);
    }
  }
}

export async function shutdownLiveTradingQueue(): Promise<void> {
  await liveTradingQueue.close();
}
