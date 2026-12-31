import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  registerDeviceTokenApi,
  unregisterDeviceTokenApi,
} from "@/features/notifications/notifications.api";
import type { CalendarEvent, CalendarReminder } from "@/types/api";

const DEFAULT_CHANNEL_ID = "default";
const REMINDER_CHANNEL_ID = "calendar-reminders";
const PUSH_TOKEN_STORAGE_KEY = "registered_expo_push_token";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Promise.all([
    Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
      name: "Thông báo chung",
      description: "Cập nhật đặt sân, kèo đấu, vãng lai và đội bóng",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      sound: "default",
    }),
    Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: "Nhắc lịch thi đấu",
      description: "Nhắc trước các lịch đặt sân, trận đấu và đá vãng lai",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      sound: "default",
    }),
  ]);
}

export async function ensureReminderNotificationChannel(): Promise<void> {
  await ensureNotificationChannels();
}

export async function requestReminderPermission(): Promise<
  "granted" | "denied" | "unsupported"
> {
  if (Platform.OS === "web") return "unsupported";
  try {
    await ensureReminderNotificationChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return "granted";
    const requested = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    return requested.granted ? "granted" : "denied";
  } catch {
    return "unsupported";
  }
}

function getProjectId(): string | null {
  const configured = Constants.expoConfig?.extra?.eas?.projectId;
  return Constants.easConfig?.projectId ??
    (typeof configured === "string" && configured.trim() ? configured : null);
}

export async function registerPushTokenIfPermissionGranted(): Promise<
  "registered" | "permission-not-granted" | "unconfigured" | "unsupported" | "failed"
> {
  if (Platform.OS === "web" || !Device.isDevice) return "unsupported";
  try {
    await ensureNotificationChannels();
    const permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) return "permission-not-granted";
    const projectId = getProjectId();
    if (!projectId) return "unconfigured";
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    if (Platform.OS !== "ios" && Platform.OS !== "android") return "unsupported";
    await registerDeviceTokenApi(token, Platform.OS);
    await SecureStore.setItemAsync(PUSH_TOKEN_STORAGE_KEY, token);
    await cancelAllLocalCalendarReminders();
    return "registered";
  } catch {
    return "failed";
  }
}

export async function registerPushTokenAfterLogin(): Promise<
  "registered" | "permission-not-granted" | "unconfigured" | "unsupported" | "failed"
> {
  if (Platform.OS === "web" || !Device.isDevice) return "unsupported";
  try {
    await ensureNotificationChannels();
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted && current.status === "undetermined") {
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
    }
    return await registerPushTokenIfPermissionGranted();
  } catch {
    return "failed";
  }
}

export async function unregisterCurrentPushToken(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const token = await SecureStore.getItemAsync(PUSH_TOKEN_STORAGE_KEY);
    if (!token) return;
    try {
      await unregisterDeviceTokenApi(token);
    } finally {
      await SecureStore.deleteItemAsync(PUSH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Token cleanup is best effort and must never block logout.
  }
}

export function reminderStableKey(
  eventType: CalendarEvent["eventType"],
  eventId: string,
  minutesBefore: number,
): string {
  return `${eventType}:${eventId}:${minutesBefore}`;
}

export async function cancelAllLocalCalendarReminders(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const calendarReminders = scheduled.filter(
      (request) => typeof request.content.data?.reminderKey === "string",
    );
    await Promise.all(
      calendarReminders.map((request) =>
        Notifications.cancelScheduledNotificationAsync(request.identifier),
      ),
    );
  } catch {
    // Backend delivery remains authoritative after push-token registration.
  }
}

export async function cancelLocalReminder(input: {
  reminderId?: string;
  stableKey: string;
}): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const matches = scheduled.filter((request) => {
      const data = request.content.data;
      return (
        (input.reminderId && data?.reminderId === input.reminderId) ||
        data?.reminderKey === input.stableKey
      );
    });
    await Promise.all(
      matches.map((request) =>
        Notifications.cancelScheduledNotificationAsync(request.identifier),
      ),
    );
  } catch {
    // The backend reminder remains authoritative if local cleanup is unavailable.
  }
}

export async function scheduleLocalReminder(
  reminder: CalendarReminder,
  event: CalendarEvent,
): Promise<"scheduled" | "past" | "unsupported" | "failed"> {
  if (Platform.OS === "web") return "unsupported";
  const date = new Date(reminder.remindAt);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) return "past";
  const stableKey = reminderStableKey(
    reminder.eventType,
    reminder.eventId,
    reminder.minutesBefore,
  );
  try {
    await ensureReminderNotificationChannel();
    await cancelLocalReminder({ reminderId: reminder.id, stableKey });
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Sắp đến lịch: ${event.title}`,
        body: `${event.venue} • ${formatLeadTime(reminder.minutesBefore)}`,
        sound: "default",
        data: {
          reminderId: reminder.id,
          reminderKey: stableKey,
          pathname: event.route.pathname,
          params: event.route.params,
          url: routeToUrl(event.route.pathname, event.route.params),
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: Platform.OS === "android" ? REMINDER_CHANNEL_ID : undefined,
      },
    });
    return "scheduled";
  } catch {
    return "failed";
  }
}

function formatLeadTime(minutes: number): string {
  if (minutes === 1440) return "còn 24 giờ";
  if (minutes === 120) return "còn 2 giờ";
  return `còn ${minutes} phút`;
}

function routeToUrl(pathname: string, params: Record<string, string>): string {
  let path = pathname;
  for (const [key, value] of Object.entries(params)) {
    path = path.replace(`[${key}]`, encodeURIComponent(value));
  }
  const remaining = Object.entries(params).filter(
    ([key]) => !pathname.includes(`[${key}]`),
  );
  if (remaining.length === 0) return path;
  return `${path}?${remaining
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&")}`;
}

export function notificationResponseUrl(
  response: Notifications.NotificationResponse,
): string | null {
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const data = response.notification.request.content.data;
  if (typeof data?.url === "string" && data.url.trim()) return data.url.trim();

  const nestedRoute = data?.route;
  const pathname =
    typeof data?.pathname === "string"
      ? data.pathname
      : nestedRoute && typeof nestedRoute === "object" && !Array.isArray(nestedRoute)
        ? (nestedRoute as Record<string, unknown>).pathname
        : null;
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return null;
  const params =
    data?.params ??
    (nestedRoute && typeof nestedRoute === "object" && !Array.isArray(nestedRoute)
      ? (nestedRoute as Record<string, unknown>).params
      : undefined);
  if (!params || typeof params !== "object" || Array.isArray(params)) return pathname;
  const stringParams = Object.fromEntries(
    Object.entries(params).filter((entry): entry is [string, string] =>
      typeof entry[1] === "string",
    ),
  );
  return routeToUrl(pathname, stringParams);
}
