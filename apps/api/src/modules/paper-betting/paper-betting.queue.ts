import { Queue } from 'bullmq';
import type { PaperBettingJobPayload } from './paper-betting.types';

export const paperBettingQueue = new Queue<PaperBettingJobPayload>(
  'paper-betting',
  {
    connection: {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? '6381'),
    },
  },
);

export async function addPaperBettingJob(
  deploymentId: string,
  intervalMs: number,
): Promise<void> {
  await paperBettingQueue.add(
    'paper-bet-tick',
    { deploymentId },
    {
      repeat: { every: intervalMs },
      jobId: `paper-bet-${deploymentId}`,
    },
  );
}

export async function removePaperBettingJob(
  deploymentId: string,
): Promise<void> {
  const repeatableJobs = await paperBettingQueue.getRepeatableJobs();
  for (const job of repeatableJobs) {
    if (job.id === `paper-bet-${deploymentId}`) {
      await paperBettingQueue.removeRepeatableByKey(job.key);
    }
  }
}

export async function shutdownPaperBettingQueue(): Promise<void> {
  await paperBettingQueue.close();
}
