import { createServer } from "http";
import type { Server as HTTPServer } from "http";
import app from "./app";
import { initializeSocket } from "./config/socket";
import { setupSocketEvents } from "./config/socketEvents";

interface SocketServerOptions {
  path?: string;
}

export const createSocketServer = (
  options: SocketServerOptions = {}
): HTTPServer => {
  const server = createServer(app);

  initializeSocket(server, { path: options.path });
  setupSocketEvents();
  return server;
};
