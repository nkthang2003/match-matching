import {
  BookingSource,
  BookingStatus,
  MatchRequestStatus,
  MatchStatus,
  PickupPostStatus,
} from "@prisma/client";
import * as cron from "node-cron";
import { prisma } from "../config/db";
import {
  createNotificationsInTx,
  emitNotifications,
} from "../modules/notifications/notifications.emitter";

let isRunning = false;

export async function finalizePastEvents(now: Date = new Date()) {
  const result = await prisma.$transaction(async (tx) => {
    const notificationsToCreate: Parameters<typeof createNotificationsInTx>[1] =
      [];

    // 1. Kèo LOOKING_FOR_OPPONENT đã qua giờ kết thúc -> CANCELLED + từ chối lời mời chờ + đóng vãng lai
    const expiredOpenMatches = await tx.match.findMany({
      where: {
        status: MatchStatus.LOOKING_FOR_OPPONENT,
        booking: { endAt: { lte: now } },
      },
      select: {
        id: true,
        pickupPost: { select: { id: true, status: true } },
        requests: {
          where: { status: MatchRequestStatus.PENDING },
          select: { id: true },
        },
      },
    });

    if (expiredOpenMatches.length > 0) {
      const openMatchIds = expiredOpenMatches.map((m) => m.id);
      await tx.match.updateMany({
        where: { id: { in: openMatchIds } },
        data: { status: MatchStatus.CANCELLED },
      });
      await tx.matchRequest.updateMany({
        where: {
          matchId: { in: openMatchIds },
          status: MatchRequestStatus.PENDING,
        },
        data: { status: MatchRequestStatus.REJECTED },
      });
      const openPickupIds = expiredOpenMatches
        .map((m) => m.pickupPost?.id)
        .filter((id): id is string => Boolean(id));
      if (openPickupIds.length > 0) {
        await tx.pickupPost.updateMany({
          where: {
            id: { in: openPickupIds },
            status: { not: PickupPostStatus.CLOSED },
          },
          data: { status: PickupPostStatus.CLOSED },
        });
      }
    }

    // 2. Kèo SCHEDULED / IN_PROGRESS đã qua giờ kết thúc -> COMPLETED + đóng vãng lai
    const finishedMatches = await tx.match.findMany({
      where: {
        status: { in: [MatchStatus.SCHEDULED, MatchStatus.IN_PROGRESS] },
        booking: { endAt: { lte: now } },
      },
      select: {
        id: true,
        pickupPost: { select: { id: true, status: true } },
      },
    });

    if (finishedMatches.length > 0) {
      const finishedMatchIds = finishedMatches.map((m) => m.id);
      await tx.match.updateMany({
        where: { id: { in: finishedMatchIds } },
        data: { status: MatchStatus.COMPLETED },
      });
      const finishedPickupIds = finishedMatches
        .map((m) => m.pickupPost?.id)
        .filter((id): id is string => Boolean(id));
      if (finishedPickupIds.length > 0) {
        await tx.pickupPost.updateMany({
          where: {
            id: { in: finishedPickupIds },
            status: { not: PickupPostStatus.CLOSED },
          },
          data: { status: PickupPostStatus.CLOSED },
        });
      }
    }

    // 3. Đơn CHECKED_IN đã qua giờ kết thúc -> COMPLETED
    const completedBookings = await tx.booking.updateMany({
      where: {
        status: BookingStatus.CHECKED_IN,
        endAt: { lte: now },
      },
      data: { status: BookingStatus.COMPLETED },
    });

    // 4. Đơn CONFIRMED (không phải OWNER_BLOCK) đã qua giờ kết thúc mà chưa check-in -> EXPIRED
    const missedBookings = await tx.booking.findMany({
      where: {
        status: BookingStatus.CONFIRMED,
        source: { not: BookingSource.OWNER_BLOCK },
        endAt: { lte: now },
      },
      select: {
        id: true,
        bookingCode: true,
        userId: true,
        pitch: {
          select: {
            name: true,
            complex: { select: { name: true, ownerId: true } },
          },
        },
      },
    });

    if (missedBookings.length > 0) {
      await tx.booking.updateMany({
        where: { id: { in: missedBookings.map((b) => b.id) } },
        data: { status: BookingStatus.EXPIRED },
      });

      for (const b of missedBookings) {
        notificationsToCreate.push({
          userId: b.userId,
          type: "BOOKING_MISSED_CHECK_IN",
          title: "Đơn đặt sân đã quá giờ check-in",
          body: `Đơn ${b.bookingCode} (${b.pitch.complex.name} · ${b.pitch.name}) đã kết thúc nhưng chưa được check-in nên được chuyển sang hết hạn.`,
          data: { bookingId: b.id },
        });
        if (b.pitch.complex.ownerId !== b.userId) {
          notificationsToCreate.push({
            userId: b.pitch.complex.ownerId,
            type: "BOOKING_MISSED_CHECK_IN",
            title: "Khách chưa check-in sau giờ đá",
            body: `Đơn ${b.bookingCode} (${b.pitch.name}) đã qua giờ kết thúc nhưng chưa được check-in.`,
            data: { bookingId: b.id },
          });
        }
      }
    }

    const notifications =
      notificationsToCreate.length > 0
        ? await createNotificationsInTx(tx, notificationsToCreate)
        : [];

    return {
      cancelledOpenMatches: expiredOpenMatches.length,
      completedMatches: finishedMatches.length,
      completedBookings: completedBookings.count,
      expiredMissedBookings: missedBookings.length,
      notifications,
    };
  });

  if (result.notifications.length > 0) {
    emitNotifications(result.notifications);
  }
  return result;
}

async function runFinalizePastEventsSweep() {
  if (isRunning) return;
  isRunning = true;
  try {
    const summary = await finalizePastEvents();
    const total =
      summary.cancelledOpenMatches +
      summary.completedMatches +
      summary.completedBookings +
      summary.expiredMissedBookings;
    if (total > 0) {
      console.log(
        `[finalize-past] Hủy ${summary.cancelledOpenMatches} kèo quá giờ tìm đối, hoàn tất ${summary.completedMatches} kèo, ${summary.completedBookings} đơn, hết hạn ${summary.expiredMissedBookings} đơn chưa check-in`,
      );
    }
  } catch (err) {
    console.error("[finalize-past] Lỗi khi chốt sự kiện quá giờ:", err);
  } finally {
    isRunning = false;
  }
}

export function startFinalizePastEventsJob() {
  void runFinalizePastEventsSweep();
  cron.schedule("*/2 * * * *", () => {
    void runFinalizePastEventsSweep();
  });
}
