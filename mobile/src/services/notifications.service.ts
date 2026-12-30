import type { NotificationItem, PaginatedResponse } from "../types/api";
import { api } from "./api";

export async function fetchUnreadCount(): Promise<number> {
  const { data } = await api.get<{ unreadCount: number }>(
    "/notifications/unread-count",
  );
  return data.unreadCount ?? 0;
}

export async function listNotifications(
  page = 1,
  limit = 20,
): Promise<PaginatedResponse<NotificationItem> & { unreadCount: number }> {
  const { data } = await api.get<
    PaginatedResponse<NotificationItem> & { unreadCount: number }
  >("/notifications", { params: { page, limit } });
  return data;
}
