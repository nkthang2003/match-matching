import { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import type {
  ListNotificationsQuery,
  RegisterDeviceTokenInput,
  UnregisterDeviceTokenInput,
} from "./notifications.schema";

export async function listMyNotifications(
  userId: string,
  query: ListNotificationsQuery,
) {
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(query.isRead !== undefined ? { isRead: query.isRead } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);

  return {
    items,
    unreadCount,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getUnreadCount(userId: string) {
  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false },
  });
  return { unreadCount };
}

export async function markNotificationRead(
  notificationId: string,
  userId: string,
) {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });
  if (!notification) {
    throw new AppError(404, "Không tìm thấy thông báo", "NOT_FOUND");
  }
  if (notification.userId !== userId) {
    throw new AppError(
      403,
      "Bạn không có quyền thao tác thông báo này",
      "FORBIDDEN",
    );
  }
  if (notification.isRead) return notification;

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
  });
}

export async function markAllNotificationsRead(userId: string) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
  return { updatedCount: result.count };
}

export async function registerDeviceToken(
  userId: string,
  input: RegisterDeviceTokenInput,
) {
  const deviceToken = await prisma.deviceToken.upsert({
    where: { expoPushToken: input.expoPushToken },
    create: { userId, ...input },
    update: { userId, platform: input.platform },
  });
  return { deviceToken };
}

export async function unregisterDeviceToken(
  userId: string,
  input: UnregisterDeviceTokenInput,
) {
  const result = await prisma.deviceToken.deleteMany({
    where: { userId, expoPushToken: input.expoPushToken },
  });
  if (result.count === 0) {
    throw new AppError(404, "Không tìm thấy thiết bị đã đăng ký", "DEVICE_TOKEN_NOT_FOUND");
  }
}
