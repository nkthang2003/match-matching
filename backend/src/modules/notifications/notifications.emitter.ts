import type { Notification, Prisma } from "@prisma/client";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import { prisma } from "../../config/db";
import { getIo } from "../../config/socket";

const expo = new Expo();
const REMINDER_CHANNEL_ID = "calendar-reminders";
const DEFAULT_CHANNEL_ID = "default";

function toPushData(notification: Notification): Record<string, unknown> {
  const base =
    notification.data &&
    typeof notification.data === "object" &&
    !Array.isArray(notification.data)
      ? (notification.data as Record<string, unknown>)
      : {};
  return {
    ...base,
    notificationId: notification.id,
    type: notification.type,
  };
}

async function sendExpoPushForNotifications(
  notifications: Notification[],
): Promise<void> {
  if (notifications.length === 0) return;

  const userIds = Array.from(new Set(notifications.map((n) => n.userId)));
  const tokens = await prisma.deviceToken.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, expoPushToken: true },
  });

  const tokensByUser = new Map<string, string[]>();
  for (const row of tokens) {
    if (!Expo.isExpoPushToken(row.expoPushToken)) continue;
    const list = tokensByUser.get(row.userId) ?? [];
    list.push(row.expoPushToken);
    tokensByUser.set(row.userId, list);
  }

  const targets: { userId: string; expoPushToken: string }[] = [];
  const messages: ExpoPushMessage[] = [];

  for (const notification of notifications) {
    const userTokens = tokensByUser.get(notification.userId);
    if (!userTokens || userTokens.length === 0) continue;
    const channelId =
      notification.type === "SCHEDULE_REMINDER"
        ? REMINDER_CHANNEL_ID
        : DEFAULT_CHANNEL_ID;
    const data = toPushData(notification);

    for (const expoPushToken of userTokens) {
      targets.push({ userId: notification.userId, expoPushToken });
      messages.push({
        to: expoPushToken,
        title: notification.title,
        body: notification.body,
        sound: "default",
        priority: "high",
        channelId,
        data,
      });
    }
  }

  if (messages.length === 0) return;

  const chunks = expo.chunkPushNotifications(messages);
  let offset = 0;

  for (const chunk of chunks) {
    const chunkTargets = targets.slice(offset, offset + chunk.length);
    offset += chunk.length;
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      const invalidTokens = tickets.flatMap((ticket, index) =>
        ticket.status === "error" &&
        ticket.details?.error === "DeviceNotRegistered"
          ? [chunkTargets[index].expoPushToken]
          : [],
      );
      if (invalidTokens.length > 0) {
        await prisma.deviceToken.deleteMany({
          where: { expoPushToken: { in: Array.from(new Set(invalidTokens)) } },
        });
      }
    } catch (error) {
      console.error("[notifications] Expo push failed:", error);
    }
  }
}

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
  void sendExpoPushForNotifications([notification]).catch((error) => {
    console.error("[notifications] Dispatch push failed:", error);
  });
}

export function emitNotifications(notifications: Notification[]): void {
  if (notifications.length === 0) return;
  const io = getIo();
  if (io) {
    for (const notification of notifications) {
      io.to(`user:${notification.userId}`).emit(
        "notification:new",
        notification,
      );
    }
  }
  void sendExpoPushForNotifications(notifications).catch((error) => {
    console.error("[notifications] Dispatch push batch failed:", error);
  });
}
