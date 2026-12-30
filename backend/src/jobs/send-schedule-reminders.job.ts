import crypto from "crypto";
import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import * as cron from "node-cron";
import { prisma } from "../config/db";
import { getAccessibleEvent, type CalendarEvent } from "../modules/calendar/calendar.service";
import { emitNotification } from "../modules/notifications/notifications.emitter";

const expo = new Expo();
const CLAIM_TIMEOUT_MS = 5 * 60_000;
const BATCH_SIZE = 100;
let isRunning = false;

function reminderData(event: CalendarEvent) {
  return {
    eventType: event.eventType,
    eventId: event.eventId,
    sourceIds: event.sourceIds,
    route: event.route,
    scheduledFor: event.startAt.toISOString(),
  };
}

async function sendExpoPush(
  userId: string,
  title: string,
  body: string,
  event: CalendarEvent,
) {
  const tokens = await prisma.deviceToken.findMany({ where: { userId } });
  const validTokens = tokens.filter((token) => Expo.isExpoPushToken(token.expoPushToken));
  if (validTokens.length === 0) return;

  const messages: ExpoPushMessage[] = validTokens.map((token) => ({
    to: token.expoPushToken,
    title,
    body,
    sound: "default",
    data: reminderData(event),
  }));
  const chunks = expo.chunkPushNotifications(messages);
  let offset = 0;
  for (const chunk of chunks) {
    const chunkTokens = validTokens.slice(offset, offset + chunk.length);
    offset += chunk.length;
    try {
      const tickets = await expo.sendPushNotificationsAsync(chunk);
      const invalidTokens = tickets.flatMap((ticket, index) =>
        ticket.status === "error" && ticket.details?.error === "DeviceNotRegistered"
          ? [chunkTokens[index].expoPushToken]
          : [],
      );
      if (invalidTokens.length > 0) {
        await prisma.deviceToken.deleteMany({
          where: { userId, expoPushToken: { in: invalidTokens } },
        });
      }
    } catch (error) {
      console.error("[schedule-reminders] Expo push failed:", error);
    }
  }
}

async function releaseOrDisableClaim(
  reminderId: string,
  claimToken: string,
  disable: boolean,
) {
  await prisma.calendarReminder.updateMany({
    where: { id: reminderId, claimToken, sentAt: null },
    data: {
      ...(disable ? { isEnabled: false } : {}),
      claimedAt: null,
      claimToken: null,
    },
  });
}

async function processReminder(reminderId: string, claimToken: string) {
  const reminder = await prisma.calendarReminder.findFirst({
    where: { id: reminderId, claimToken, isEnabled: true, sentAt: null },
  });
  if (!reminder) return;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.calendarReminder.findFirst({
        where: {
          id: reminder.id,
          claimToken,
          isEnabled: true,
          sentAt: null,
        },
      });
      if (!claimed) return null;

      const event = await getAccessibleEvent(
        claimed.userId,
        claimed.eventType,
        claimed.eventId,
        tx,
      );
      if (!event || event.startAt.getTime() !== claimed.scheduledFor.getTime()) {
        await tx.calendarReminder.updateMany({
          where: { id: claimed.id, claimToken, sentAt: null },
          data: { isEnabled: false, claimedAt: null, claimToken: null },
        });
        return null;
      }

      const title = `Sắp đến lịch: ${event.title}`;
      const body = `Lịch bắt đầu lúc ${event.startAt.toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })} tại ${event.venue}.`;
      const notification = await tx.notification.create({
        data: {
          userId: claimed.userId,
          type: "SCHEDULE_REMINDER",
          title,
          body,
          data: reminderData(event),
        },
      });
      const marked = await tx.calendarReminder.updateMany({
        where: { id: claimed.id, claimToken, isEnabled: true, sentAt: null },
        data: { sentAt: new Date(), claimedAt: null, claimToken: null },
      });
      if (marked.count !== 1) throw new Error("REMINDER_CLAIM_LOST");
      return { notification, event };
    });

    if (!result) return;
    emitNotification(result.notification);
    await sendExpoPush(
      result.notification.userId,
      result.notification.title,
      result.notification.body,
      result.event,
    );
  } catch (error) {
    console.error(`[schedule-reminders] Failed reminder ${reminder.id}:`, error);
    await releaseOrDisableClaim(reminder.id, claimToken, false).catch((releaseError) => {
      console.error("[schedule-reminders] Failed to release claim:", releaseError);
    });
  }
}

export async function runScheduleReminderSweep() {
  const now = new Date();
  const claimExpiredBefore = new Date(now.getTime() - CLAIM_TIMEOUT_MS);
  const due = await prisma.calendarReminder.findMany({
    where: {
      isEnabled: true,
      sentAt: null,
      remindAt: { lte: now },
      OR: [{ claimedAt: null }, { claimedAt: { lt: claimExpiredBefore } }],
    },
    select: { id: true },
    orderBy: { remindAt: "asc" },
    take: BATCH_SIZE,
  });

  for (const candidate of due) {
    const claimToken = crypto.randomUUID();
    const claimed = await prisma.calendarReminder.updateMany({
      where: {
        id: candidate.id,
        isEnabled: true,
        sentAt: null,
        remindAt: { lte: now },
        OR: [{ claimedAt: null }, { claimedAt: { lt: claimExpiredBefore } }],
      },
      data: { claimedAt: now, claimToken },
    });
    if (claimed.count === 1) await processReminder(candidate.id, claimToken);
  }
}

async function runSafely() {
  if (isRunning) return;
  isRunning = true;
  try {
    await runScheduleReminderSweep();
  } catch (error) {
    console.error("[schedule-reminders] Sweep failed:", error);
  } finally {
    isRunning = false;
  }
}

export function startScheduleRemindersJob() {
  void runSafely();
  cron.schedule("* * * * *", () => void runSafely());
}
