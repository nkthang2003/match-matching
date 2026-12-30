import { api } from "@/services/api";
import type { NotificationItem, NotificationsResponse } from "@/types/api";

export type { NotificationItem } from "@/types/api";

export interface ListNotificationsParams {
  isRead?: boolean;
  page?: number;
  limit?: number;
}

export async function listNotificationsApi(
  params: ListNotificationsParams = {},
): Promise<NotificationsResponse> {
  const { data } = await api.get<NotificationsResponse>("/notifications", {
    params: {
      ...(params.isRead !== undefined ? { isRead: params.isRead } : {}),
      page: params.page ?? 1,
      limit: params.limit ?? 30,
    },
  });
  return data;
}

export async function getUnreadCountApi(): Promise<number> {
  const { data } = await api.get<{ unreadCount: number }>(
    "/notifications/unread-count",
  );
  return data.unreadCount;
}

export async function markNotificationReadApi(
  id: string,
): Promise<NotificationItem> {
  const { data } = await api.patch<{ notification: NotificationItem }>(
    `/notifications/${id}/read`,
  );
  return data.notification;
}

export async function markAllNotificationsReadApi(): Promise<void> {
  await api.patch("/notifications/read-all");
}

export async function registerDeviceTokenApi(
  expoPushToken: string,
  platform: "ios" | "android",
): Promise<void> {
  await api.post("/notifications/device-tokens", { expoPushToken, platform });
}

export async function unregisterDeviceTokenApi(
  expoPushToken: string,
): Promise<void> {
  await api.delete("/notifications/device-tokens", {
    data: { expoPushToken },
  });
}
