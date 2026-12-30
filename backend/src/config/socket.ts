import type { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { env } from "./env";

let ioInstance: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  if (ioInstance) return ioInstance;

  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN === "*" ? "*" : env.CLIENT_ORIGIN.split(","),
      credentials: env.CLIENT_ORIGIN !== "*",
    },
  });

  return ioInstance;
}

export function getIo(): Server | null {
  return ioInstance;
}
