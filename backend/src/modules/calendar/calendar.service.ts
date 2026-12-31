import {
  BookingSource,
  BookingStatus,
  CalendarEventType,
  MatchStatus,
  PickupApplicationStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import type {
  ListCalendarEventsQuery,
  UpdateReminderInput,
  UpsertReminderInput,
} from "./calendar.schema";

const activeBookingStatuses: BookingStatus[] = [
  BookingStatus.CONFIRMED,
  BookingStatus.CHECKED_IN,
];
const activeMatchStatuses: MatchStatus[] = [
  MatchStatus.LOOKING_FOR_OPPONENT,
  MatchStatus.SCHEDULED,
  MatchStatus.IN_PROGRESS,
];

const calendarBookingInclude = {
  pitch: { include: { complex: true } },
  user: {
    select: {
      id: true,
      fullName: true,
      captainedTeams: {
        select: {
          id: true,
          name: true,
          members: { select: { userId: true } },
        },
      },
    },
  },
  match: {
    include: {
      hostTeam: {
        include: { members: { select: { userId: true } } },
      },
      opponentTeam: {
        include: { members: { select: { userId: true } } },
      },
      pickupPost: {
        include: { applications: true },
      },
    },
  },
} satisfies Prisma.BookingInclude;

type CalendarBooking = Prisma.BookingGetPayload<{
  include: typeof calendarBookingInclude;
}>;

export interface CalendarEvent {
  eventType: CalendarEventType;
  eventId: string;
  sourceIds: {
    bookingId: string;
    matchId: string | null;
    pickupPostId: string | null;
    pickupApplicationId: string | null;
  };
  title: string;
  startAt: Date;
  endAt: Date;
  venue: string;
  address: string;
  district: string;
  status: string;
  route: {
    pathname: string;
    params: Record<string, string>;
  };
}

function isActiveMatch(booking: CalendarBooking) {
  return Boolean(
    booking.match && activeMatchStatuses.includes(booking.match.status),
  );
}

function isTeamParticipant(booking: CalendarBooking, userId: string) {
  const match = booking.match;
  if (!match || !isActiveMatch(booking)) return false;
  return (
    match.creatorId === userId ||
    match.hostTeam?.members.some((member) => member.userId === userId) === true ||
    match.opponentTeam?.members.some((member) => member.userId === userId) === true
  );
}

function approvedPickupApplication(booking: CalendarBooking, userId: string) {
  if (!isActiveMatch(booking)) return undefined;
  return booking.match?.pickupPost?.applications.find(
    (application) =>
      application.userId === userId &&
      application.status === PickupApplicationStatus.APPROVED,
  );
}

function eventTitle(
  booking: CalendarBooking,
  type: CalendarEventType,
  userId: string,
) {
  const match = booking.match;
  const teamNames = [match?.hostTeam?.name, match?.opponentTeam?.name].filter(
    (name): name is string => Boolean(name),
  );
  if (type === CalendarEventType.BOOKING) {
    if (booking.userId !== userId) {
      const sharedTeam = booking.user.captainedTeams.find((t) =>
        t.members.some((m) => m.userId === userId),
      );
      if (sharedTeam) {
        return `Lịch sân ${booking.pitch.name} (${sharedTeam.name})`;
      }
      return `Lịch sân ${booking.pitch.name} · Đội trưởng ${booking.user.fullName}`;
    }
    return `Đặt sân ${booking.pitch.name}`;
  }
  if (type === CalendarEventType.PICKUP) {
    return teamNames.length > 0
      ? `Đá vãng lai cùng ${teamNames.join(" vs ")}`
      : "Lịch đá vãng lai";
  }
  return teamNames.length > 0
    ? `Trận đấu ${teamNames.join(" vs ")}`
    : "Trận đấu bóng đá";
}

function toCalendarEvent(booking: CalendarBooking, userId: string): CalendarEvent {
  const matchParticipant = isTeamParticipant(booking, userId);
  const pickupApplication = approvedPickupApplication(booking, userId);
  const eventType = matchParticipant
    ? CalendarEventType.MATCH
    : pickupApplication
      ? CalendarEventType.PICKUP
      : CalendarEventType.BOOKING;
  const match = booking.match;
  const eventId =
    eventType === CalendarEventType.MATCH
      ? match!.id
      : eventType === CalendarEventType.PICKUP
        ? pickupApplication!.id
        : booking.id;
  const route: CalendarEvent["route"] =
    eventType === CalendarEventType.BOOKING
      ? { pathname: "/booking/[id]", params: { id: booking.id } }
      : eventType === CalendarEventType.MATCH
        ? { pathname: "/matches/[id]", params: { id: match!.id } }
        : {
            pathname: "/pickup/[id]",
            params: { id: match!.pickupPost!.id, matchId: match!.id },
          };

  return {
    eventType,
    eventId,
    sourceIds: {
      bookingId: booking.id,
      matchId: match?.id ?? null,
      pickupPostId: match?.pickupPost?.id ?? null,
      pickupApplicationId: pickupApplication?.id ?? null,
    },
    title: eventTitle(booking, eventType, userId),
    startAt: booking.startAt,
    endAt: booking.endAt,
    venue: `${booking.pitch.complex.name} - ${booking.pitch.name}`,
    address: booking.pitch.complex.address,
    district: booking.pitch.complex.district,
    status:
      eventType === CalendarEventType.BOOKING
        ? booking.status
        : eventType === CalendarEventType.MATCH
          ? match!.status
          : pickupApplication!.status,
    route,
  };
}

function accessWhere(userId: string): Prisma.BookingWhereInput {
  return {
    OR: [
      { userId },
      {
        source: { not: BookingSource.OWNER_BLOCK },
        match: { is: null },
        user: {
          captainedTeams: {
            some: {
              members: { some: { userId } },
            },
          },
        },
      },
      {
        match: {
          is: {
            status: { in: activeMatchStatuses },
            OR: [
              { creatorId: userId },
              { hostTeam: { is: { members: { some: { userId } } } } },
              { opponentTeam: { is: { members: { some: { userId } } } } },
              {
                pickupPost: {
                  is: {
                    applications: {
                      some: { userId, status: PickupApplicationStatus.APPROVED },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    ],
  };
}

export async function listCalendarEvents(
  userId: string,
  query: ListCalendarEventsQuery,
) {
  const now = new Date();
  const effectiveFrom = query.from > now ? query.from : now;
  if (effectiveFrom >= query.to) return { events: [] };

  const bookings = await prisma.booking.findMany({
    where: {
      status: { in: activeBookingStatuses },
      startAt: { gte: effectiveFrom, lt: query.to },
      ...accessWhere(userId),
    },
    include: calendarBookingInclude,
    orderBy: { startAt: "asc" },
  });
  return { events: bookings.map((booking) => toCalendarEvent(booking, userId)) };
}

export async function getAccessibleEvent(
  userId: string,
  eventType: CalendarEventType,
  eventId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<CalendarEvent | null> {
  const identityWhere: Prisma.BookingWhereInput =
    eventType === CalendarEventType.BOOKING
      ? { id: eventId }
      : eventType === CalendarEventType.MATCH
        ? { match: { is: { id: eventId } } }
        : {
            match: {
              is: {
                pickupPost: {
                  is: { applications: { some: { id: eventId, userId } } },
                },
              },
            },
          };
  const booking = await db.booking.findFirst({
    where: {
      status: { in: activeBookingStatuses },
      ...identityWhere,
      ...accessWhere(userId),
    },
    include: calendarBookingInclude,
  });
  if (!booking) return null;
  const event = toCalendarEvent(booking, userId);
  return event.eventType === eventType && event.eventId === eventId ? event : null;
}

export async function listReminders(userId: string) {
  const reminders = await prisma.calendarReminder.findMany({
    where: { userId },
    orderBy: [{ scheduledFor: "asc" }, { minutesBefore: "desc" }],
  });
  return { reminders };
}

export async function upsertReminder(userId: string, input: UpsertReminderInput) {
  const event = await getAccessibleEvent(userId, input.eventType, input.eventId);
  if (!event) {
    throw new AppError(404, "Không tìm thấy lịch thi đấu có thể truy cập", "CALENDAR_EVENT_NOT_FOUND");
  }
  if (event.startAt <= new Date()) {
    throw new AppError(400, "Không thể tạo nhắc lịch cho sự kiện đã bắt đầu", "EVENT_ALREADY_STARTED");
  }
  const remindAt = new Date(event.startAt.getTime() - input.minutesBefore * 60_000);
  const reminder = await prisma.calendarReminder.upsert({
    where: {
      userId_eventType_eventId_minutesBefore: {
        userId,
        eventType: input.eventType,
        eventId: input.eventId,
        minutesBefore: input.minutesBefore,
      },
    },
    create: {
      userId,
      eventType: input.eventType,
      eventId: input.eventId,
      minutesBefore: input.minutesBefore,
      scheduledFor: event.startAt,
      remindAt,
      isEnabled: input.isEnabled,
    },
    update: {
      scheduledFor: event.startAt,
      remindAt,
      isEnabled: input.isEnabled,
      sentAt: null,
      claimedAt: null,
      claimToken: null,
    },
  });
  return { reminder, event };
}

async function ownedReminder(id: string, userId: string) {
  const reminder = await prisma.calendarReminder.findUnique({ where: { id } });
  if (!reminder) {
    throw new AppError(404, "Không tìm thấy nhắc lịch", "REMINDER_NOT_FOUND");
  }
  if (reminder.userId !== userId) {
    throw new AppError(403, "Bạn không có quyền thao tác nhắc lịch này", "FORBIDDEN");
  }
  return reminder;
}

export async function updateReminder(
  id: string,
  userId: string,
  input: UpdateReminderInput,
) {
  const existing = await ownedReminder(id, userId);
  if (!input.isEnabled) {
    return prisma.calendarReminder.update({
      where: { id },
      data: { isEnabled: false, claimedAt: null, claimToken: null },
    });
  }
  const event = await getAccessibleEvent(userId, existing.eventType, existing.eventId);
  if (!event || event.startAt <= new Date()) {
    throw new AppError(400, "Sự kiện không còn hoạt động hoặc đã bắt đầu", "EVENT_NOT_ACTIVE");
  }
  return prisma.calendarReminder.update({
    where: { id },
    data: {
      isEnabled: true,
      scheduledFor: event.startAt,
      remindAt: new Date(event.startAt.getTime() - existing.minutesBefore * 60_000),
      sentAt: null,
      claimedAt: null,
      claimToken: null,
    },
  });
}

export async function deleteReminder(id: string, userId: string) {
  await ownedReminder(id, userId);
  await prisma.calendarReminder.delete({ where: { id } });
}
