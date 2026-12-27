import { Emitter } from "@socket.io/redis-emitter";
import { Emitter as PostgresEmitter } from "@socket.io/postgres-emitter";
import { env } from "../config/env";
import { getIO } from "../config/socket";
import { ensureRealtimeRedisReady, getRealtimeRedisPublisher } from "../config/realtimeRedis";
import { ensureRealtimePostgresReady, getRealtimePostgres, useRealtimePostgres } from "../config/realtimePostgres";

let emitter: Emitter | undefined;
let postgresEmitter: PostgresEmitter | undefined;

export const publishConversationMessage = async (
  conversationId: string,
  message: {
    id: string;
    conversationId: string;
    senderId: string;
    senderName: string;
    content: string;
    createdAt: Date;
  }
): Promise<void> => {
  if (env.REDIS_URL) {
    await ensureRealtimeRedisReady();
    emitter ??= new Emitter(getRealtimeRedisPublisher());
    emitter.to(conversationId).emit("message_received", message);
    return;
  }

  if (useRealtimePostgres()) {
    await ensureRealtimePostgresReady();
    postgresEmitter ??= new PostgresEmitter(getRealtimePostgres());
    postgresEmitter.to(conversationId).emit("message_received", message);
    return;
  }

  getIO().to(conversationId).emit("message_received", message);
};
