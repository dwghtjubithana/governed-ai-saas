import { Queue } from 'bullmq';

export type BacktestJobPayload = {
  backtestId: string;
};

export const backtestQueue = new Queue<BacktestJobPayload>('backtests', {
  connection: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? '6381'),
  },
});

export async function shutdownBacktestQueue(): Promise<void> {
  await backtestQueue.close();
}
