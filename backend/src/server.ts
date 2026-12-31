import http from "http";
import app from "./app";
import { env } from "./config/env";
import { initSocketServer } from "./config/socket";
import { startExpireHoldsJob } from "./jobs/expire-holds.job";
import { startFinalizePastEventsJob } from "./jobs/finalize-past-events.job";
import { startScheduleRemindersJob } from "./jobs/send-schedule-reminders.job";
import { registerChatSocketHandlers } from "./modules/chat/chat.socket";

const httpServer = http.createServer(app);
const io = initSocketServer(httpServer);
registerChatSocketHandlers(io);

// Giữ lại log debug (chỉ chạy sau khi socket vượt qua middleware JWT ở chat.socket.ts)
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
  startFinalizePastEventsJob();
  startScheduleRemindersJob();
});
