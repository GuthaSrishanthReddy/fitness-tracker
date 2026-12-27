import Redis from "ioredis";
import { env } from "./env";

let publisher: Redis | undefined;
let subscriber: Redis | undefined;

const createClient = () => {
  const client = new Redis(env.REDIS_URL!, {
    maxRetriesPerRequest: null,
    retryStrategy: (attempt) => Math.min(attempt * 1000, 5000),
  });
  client.on("error", () => {
    console.error("Realtime Redis connection error.");
  });
  return client;
};

export const getRealtimeRedisPublisher = (): Redis => {
  if (!env.REDIS_URL) {
    throw new Error("REDIS_URL is required for shared realtime events.");
  }
  publisher ??= createClient();
  return publisher;
};

export const getRealtimeRedisSubscriber = (): Redis => {
  if (!subscriber) {
    subscriber = getRealtimeRedisPublisher().duplicate();
    subscriber.on("error", () => {
      console.error("Realtime Redis subscriber error.");
    });
  }
  return subscriber;
};

const waitForReady = (client: Redis): Promise<void> => {
  if (client.status === "ready") return Promise.resolve();

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      client.off("ready", onReady);
      reject(new Error("Timed out connecting to realtime Redis."));
    }, 8000);
    const onReady = () => {
      clearTimeout(timeout);
      resolve();
    };
    client.once("ready", onReady);
  });
};

export const ensureRealtimeRedisReady = async (
  requireSubscriber = false
): Promise<void> => {
  const clients = [getRealtimeRedisPublisher()];
  if (requireSubscriber) clients.push(getRealtimeRedisSubscriber());
  await Promise.all(clients.map(waitForReady));
};
