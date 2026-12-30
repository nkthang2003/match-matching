import type { Notification, Prisma } from "@prisma/client";
import { getIo } from "../../config/socket";

export async function createNotificationInTx(
  tx: Prisma.TransactionClient,
  data: Prisma.NotificationUncheckedCreateInput,
): Promise<Notification> {
  return tx.notification.create({ data });
}

export async function createNotificationsInTx(
  tx: Prisma.TransactionClient,
  data: Prisma.NotificationCreateManyInput[],
): Promise<Notification[]> {
  if (data.length === 0) return [];
  return tx.notification.createManyAndReturn({ data });
}

export function emitNotification(notification: Notification): void {
  getIo()
    ?.to(`user:${notification.userId}`)
    .emit("notification:new", notification);
}

export function emitNotifications(notifications: Notification[]): void {
  const io = getIo();
  if (!io || notifications.length === 0) return;

  for (const notification of notifications) {
    io.to(`user:${notification.userId}`).emit("notification:new", notification);
  }
}
