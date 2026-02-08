import { Queue } from 'bullmq';

export type PaperTradingJobPayload = {
  deploymentId: string;
};

export const paperTradingQueue = new Queue<PaperTradingJobPayload>(
  'paper-trading',
  {
    connection: {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? '6381'),
    },
  },
);

export async function addPaperTradingJob(
  deploymentId: string,
  intervalMs: number,
): Promise<void> {
  await paperTradingQueue.add(
    'paper-tick',
    { deploymentId },
    {
      repeat: { every: intervalMs },
      jobId: `paper-${deploymentId}`,
    },
  );
}

export async function removePaperTradingJob(
  deploymentId: string,
): Promise<void> {
  const repeatableJobs = await paperTradingQueue.getRepeatableJobs();
  for (const job of repeatableJobs) {
    if (job.id === `paper-${deploymentId}`) {
      await paperTradingQueue.removeRepeatableByKey(job.key);
    }
  }
}

export async function shutdownPaperTradingQueue(): Promise<void> {
  await paperTradingQueue.close();
}
