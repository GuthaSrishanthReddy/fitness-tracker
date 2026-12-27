import { Server as HTTPServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { createAdapter as createPostgresAdapter } from "@socket.io/postgres-adapter";
import { corsConfig, isAllowedOrigin } from "./cors";
import { env } from "./env";
import {
  ensureRealtimeRedisReady,
  getRealtimeRedisPublisher,
  getRealtimeRedisSubscriber,
} from "./realtimeRedis";
import { ensureRealtimePostgresReady, getRealtimePostgres, useRealtimePostgres } from "./realtimePostgres";

let io: SocketIOServer | undefined;

const logPostgresAdapterError = (error: Error) => {
  const errorCode =
    "code" in error && typeof error.code === "string" ? error.code : error.name;
  console.error("Realtime PostgreSQL adapter error:", errorCode);
};

export const initializeSocket = (
  server: HTTPServer,
  options: { path?: string } = {}
): SocketIOServer => {
  io = new SocketIOServer(server, {
    path: options.path ?? "/socket.io",
    cors: corsConfig,
    transports: ["websocket", "polling"],
    allowRequest: (request, callback) => {
      callback(null, isSocketOriginAllowed(request.headers.origin));
    },
  });

  if (env.REDIS_URL) {
    io.adapter(createAdapter(
      getRealtimeRedisPublisher(),
      getRealtimeRedisSubscriber()
    ));
  } else if (useRealtimePostgres()) {
    io.adapter(createPostgresAdapter(getRealtimePostgres(), {
      errorHandler: logPostgresAdapterError,
    }));
  }

  return io;
};

export const ensureSocketInfrastructure = async (): Promise<void> => {
  if (env.REDIS_URL) await ensureRealtimeRedisReady(true);
  else if (useRealtimePostgres()) await ensureRealtimePostgresReady();
};

export const isSocketOriginAllowed = (origin: string | undefined): boolean =>
  !origin || isAllowedOrigin(origin);

export const getIO = (): SocketIOServer => {
  if (!io) {
    throw new Error("Socket.IO not initialized");
  }
  return io;
};
