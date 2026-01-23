import { Queue } from 'bullmq';

export type TurnJobPayload = {
  turnId: string;
};

export const turnQueue = new Queue<TurnJobPayload>('turns', {
  connection: {
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: Number(process.env.REDIS_PORT ?? '6381'),
  },
});

export async function shutdownTurnQueue(): Promise<void> {
  await turnQueue.close();
}
