import * as cron from "node-cron";
import { releaseExpiredHolds } from "../modules/bookings/bookings.service";

let isRunning = false;

async function runExpireHoldsSweep() {
  if (isRunning) return;
  isRunning = true;
  try {
    const releasedCount = await releaseExpiredHolds();
    if (releasedCount > 0) {
      console.log(`[expire-holds] Đã nhả ${releasedCount} đơn HOLD quá hạn`);
    }
  } catch (err) {
    console.error("[expire-holds] Lỗi khi quét đơn HOLD quá hạn:", err);
  } finally {
    isRunning = false;
  }
}

export function startExpireHoldsJob() {
  // Quét ngay 1 lần khi server khởi động
  void runExpireHoldsSweep();

  // Chạy mỗi phút để đồng bộ DB kể cả khi không có ai gọi GET availability
  cron.schedule("* * * * *", () => {
    void runExpireHoldsSweep();
  });
}
