import { io, type Socket } from "socket.io-client";
import { SOCKET_URL } from "../config/env";

let socketInstance: Socket | null = null;

export function getSocket(): Socket | null {
  return socketInstance;
}

export function connectSocket(accessToken: string): Socket {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      transports: ["websocket"],
      autoConnect: false,
      auth: { token: accessToken },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1500,
    });
  } else {
    socketInstance.auth = { token: accessToken };
  }

  if (!socketInstance.connected) {
    socketInstance.connect();
  }

  return socketInstance;
}

export function syncSocketToken(accessToken: string): void {
  if (!socketInstance) return;
  socketInstance.auth = { token: accessToken };
  if (!socketInstance.connected) {
    socketInstance.connect();
  }
}

export function disconnectSocket(): void {
  if (!socketInstance) return;
  socketInstance.removeAllListeners();
  socketInstance.disconnect();
  socketInstance = null;
}
