import http from "http";
import { Server } from "socket.io";
import app from "./app";
import { env } from "./config/env";
import { startExpireHoldsJob } from "./jobs/expire-holds.job";

const httpServer = http.createServer(app);

export const io = new Server(httpServer, {
  cors: {
    origin: env.CLIENT_ORIGIN === "*" ? "*" : env.CLIENT_ORIGIN.split(","),
  },
});

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  socket.on("disconnect", () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

// Bind 0.0.0.0 để điện thoại thật cùng Wi-Fi gọi được qua IP LAN
httpServer.listen(env.PORT, "0.0.0.0", () => {
  console.log(`API running at http://localhost:${env.PORT}/api/v1/health`);
  startExpireHoldsJob();
});
