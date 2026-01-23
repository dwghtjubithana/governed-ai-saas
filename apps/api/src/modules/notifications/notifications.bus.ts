import IORedis from 'ioredis';

const REDIS_HOST = process.env.REDIS_HOST ?? '127.0.0.1';
const REDIS_PORT = Number(process.env.REDIS_PORT ?? '6381');

export const NOTIFICATIONS_CHANNEL = 'notifications.events';

let publisher: IORedis | undefined;
let subscriber: IORedis | undefined;

export function getPublisher(): IORedis {
  if (!publisher) {
    publisher = new IORedis({ host: REDIS_HOST, port: REDIS_PORT });
  }
  return publisher;
}

export function getSubscriber(): IORedis {
  if (!subscriber) {
    subscriber = new IORedis({ host: REDIS_HOST, port: REDIS_PORT });
  }
  return subscriber;
}

export async function publishNotification(
  event: string,
  payload: unknown,
): Promise<void> {
  try {
    const message = JSON.stringify({ event, payload });
    await getPublisher().publish(NOTIFICATIONS_CHANNEL, message);
  } catch {
    // Best-effort; realtime events should not break core flows.
  }
}

export async function closeNotificationsBus(): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (subscriber) {
    tasks.push(subscriber.quit());
    subscriber = undefined;
  }
  if (publisher) {
    tasks.push(publisher.quit());
    publisher = undefined;
  }
  await Promise.allSettled(tasks);
}
