import crypto from "crypto";
import {
  ApprovalStatus,
  BookingSlotStatus,
  BookingSource,
  BookingStatus,
  Prisma,
  UserRole,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import {
  calculatePriceForRange,
  getVnMinutesOfDay,
  parseTimeToMinutes,
  toVnDateString,
} from "../../utils/vn-time";
import type { HoldBookingInput, ListMyBookingsQuery } from "./bookings.schema";

const HOLD_MINUTES = 10;
const DEPOSIT_RATE = 0.3;
const ACTIVE_SLOT_STATUSES: BookingSlotStatus[] = [
  BookingSlotStatus.HOLD,
  BookingSlotStatus.PENDING_CONFIRM,
  BookingSlotStatus.CONFIRMED,
  BookingSlotStatus.CHECKED_IN,
  BookingSlotStatus.BLOCKED,
];

function generateBookingCode(startAt: Date): string {
  const datePart = toVnDateString(startAt).replaceAll("-", "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `PM-${datePart}-${suffix}`;
}

function isSlotConflictError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : "";
  if (
    message.includes("23P01") ||
    message.includes("no_overlapping_active_slots") ||
    message.includes("no_overlapping_primary_slots")
  ) {
    return true;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2004") return true;
    const metaText = JSON.stringify(err.meta ?? {});
    return (
      metaText.includes("23P01") ||
      metaText.includes("no_overlapping_active_slots") ||
      metaText.includes("no_overlapping_primary_slots")
    );
  }
  return false;
}

/**
 * Tìm toàn bộ sân liên đới theo hướng dọc:
 * - Đi lên lấy các sân cha (vd 5A -> 7A)
 * - Đi xuống lấy các sân con (vd 7A -> 5A, 5B)
 * Không lan ngang sang sân anh em (đặt 5A không khóa 5B).
 */
async function getRelatedPitchIds(
  tx: Prisma.TransactionClient,
  targetPitchId: string,
): Promise<string[]> {
  const related = new Set<string>();

  // Walk UP (ancestors)
  let upQueue = [targetPitchId];
  while (upQueue.length > 0) {
    const links = await tx.pitchLink.findMany({
      where: { childPitchId: { in: upQueue } },
      select: { parentPitchId: true },
    });
    const next: string[] = [];
    for (const link of links) {
      if (
        link.parentPitchId !== targetPitchId &&
        !related.has(link.parentPitchId)
      ) {
        related.add(link.parentPitchId);
        next.push(link.parentPitchId);
      }
    }
    upQueue = next;
  }

  // Walk DOWN (descendants)
  let downQueue = [targetPitchId];
  while (downQueue.length > 0) {
    const links = await tx.pitchLink.findMany({
      where: { parentPitchId: { in: downQueue } },
      select: { childPitchId: true },
    });
    const next: string[] = [];
    for (const link of links) {
      if (
        link.childPitchId !== targetPitchId &&
        !related.has(link.childPitchId)
      ) {
        related.add(link.childPitchId);
        next.push(link.childPitchId);
      }
    }
    downQueue = next;
  }

  return Array.from(related);
}

/**
 * Giải phóng các đơn HOLD đã quá hạn để bảng bookings và booking_slots luôn đồng bộ.
 */
export async function releaseExpiredHolds(
  db: Prisma.TransactionClient | typeof prisma = prisma,
  scope?: {
    pitchIds?: string[];
    startAt?: Date;
    endAt?: Date;
  },
): Promise<number> {
  const now = new Date();
  const where: Prisma.BookingWhereInput = {
    status: BookingStatus.HOLD,
    holdExpiresAt: { not: null, lte: now },
  };

  if (scope?.pitchIds && scope.pitchIds.length > 0) {
    where.slots = {
      some: {
        pitchId: { in: scope.pitchIds },
        status: { in: ACTIVE_SLOT_STATUSES },
        ...(scope.startAt && scope.endAt
          ? { startAt: { lt: scope.endAt }, endAt: { gt: scope.startAt } }
          : {}),
      },
    };
  }

  const expired = await db.booking.findMany({
    where,
    select: { id: true },
  });

  if (expired.length === 0) return 0;

  const expiredIds = expired.map((b) => b.id);
  await db.booking.updateMany({
    where: { id: { in: expiredIds }, status: BookingStatus.HOLD },
    data: { status: BookingStatus.EXPIRED },
  });
  await db.bookingSlot.updateMany({
    where: {
      bookingId: { in: expiredIds },
      status: { in: ACTIVE_SLOT_STATUSES },
    },
    data: { status: BookingSlotStatus.RELEASED },
  });

  return expiredIds.length;
}

function validateBookingTimeWindow(
  startAt: Date,
  endAt: Date,
  openTime: string,
  closeTime: string,
) {
  const now = new Date();
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    throw new AppError(
      400,
      "Thời gian đặt sân không hợp lệ",
      "INVALID_TIME_RANGE",
    );
  }
  if (endAt.getTime() <= startAt.getTime()) {
    throw new AppError(
      400,
      "Giờ kết thúc phải lớn hơn giờ bắt đầu",
      "INVALID_TIME_RANGE",
    );
  }
  if (startAt.getTime() <= now.getTime()) {
    throw new AppError(
      400,
      "Thời gian bắt đầu phải lớn hơn thời điểm hiện tại",
      "PAST_BOOKING_TIME",
    );
  }

  const isAligned =
    startAt.getUTCMinutes() % 30 === 0 &&
    startAt.getUTCSeconds() === 0 &&
    startAt.getUTCMilliseconds() === 0 &&
    endAt.getUTCMinutes() % 30 === 0 &&
    endAt.getUTCSeconds() === 0 &&
    endAt.getUTCMilliseconds() === 0;
  if (!isAligned) {
    throw new AppError(
      400,
      "Giờ đặt và giờ trả sân phải chẵn theo mốc 30 phút (:00 hoặc :30)",
      "MISALIGNED_TIME_SLOT",
    );
  }

  const durationMin = Math.round((endAt.getTime() - startAt.getTime()) / 60000);
  if (durationMin < 60 || durationMin > 240) {
    throw new AppError(
      400,
      "Thời lượng đặt sân phải từ 60 phút đến 240 phút",
      "INVALID_DURATION",
    );
  }

  const startMin = getVnMinutesOfDay(startAt);
  const endMin = startMin + durationMin;
  if (endMin > 1440) {
    throw new AppError(
      400,
      "Chưa hỗ trợ đặt sân vắt qua ngày hôm sau",
      "CROSS_DAY_BOOKING_NOT_SUPPORTED",
    );
  }

  const openMin = parseTimeToMinutes(openTime);
  const closeMin = parseTimeToMinutes(closeTime);
  if (startMin < openMin || endMin > closeMin) {
    throw new AppError(
      400,
      `Khung giờ nằm ngoài giờ mở cửa (${openTime}–${closeTime})`,
      "OUTSIDE_OPERATING_HOURS",
    );
  }
}

export async function createHoldBooking(
  userId: string,
  input: HoldBookingInput,
) {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);

  try {
    return await prisma.$transaction(async (tx) => {
      const pitch = await tx.pitch.findUnique({
        where: { id: input.pitchId },
        include: {
          complex: {
            select: {
              id: true,
              name: true,
              address: true,
              district: true,
              openTime: true,
              closeTime: true,
              approvalStatus: true,
            },
          },
          pricingRules: true,
        },
      });

      if (
        !pitch ||
        !pitch.isActive ||
        pitch.complex.approvalStatus !== ApprovalStatus.APPROVED
      ) {
        throw new AppError(
          404,
          "Không tìm thấy sân khả dụng",
          "PITCH_NOT_FOUND",
        );
      }

      validateBookingTimeWindow(
        startAt,
        endAt,
        pitch.complex.openTime,
        pitch.complex.closeTime,
      );

      const { totalAmount, breakdown } = calculatePriceForRange(
        pitch.pricingRules,
        startAt,
        endAt,
      );
      const depositAmount = Math.min(
        totalAmount,
        Math.round((totalAmount * DEPOSIT_RATE) / 1000) * 1000,
      );

      const linkedPitchIds = await getRelatedPitchIds(tx, pitch.id);
      const affectedPitchIds = [pitch.id, ...linkedPitchIds].sort();

      // Khóa advisory theo thứ tự pitchId tăng dần để tránh deadlock khi 2 request cùng lúc
      for (const pid of affectedPitchIds) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pid}::text, 0))`;
      }

      // Tự giải phóng hold quá hạn đang cản khe giờ này trước khi chèn slot mới
      await releaseExpiredHolds(tx, {
        pitchIds: affectedPitchIds,
        startAt,
        endAt,
      });

      const holdExpiresAt = new Date(Date.now() + HOLD_MINUTES * 60 * 1000);
      const booking = await tx.booking.create({
        data: {
          bookingCode: generateBookingCode(startAt),
          userId,
          pitchId: pitch.id,
          source: BookingSource.ONLINE,
          startAt,
          endAt,
          totalAmount,
          depositAmount,
          status: BookingStatus.HOLD,
          holdExpiresAt,
          qrToken: crypto.randomBytes(24).toString("base64url"),
          note: input.note,
        },
      });

      const slotsData: Prisma.BookingSlotCreateManyInput[] = [
        {
          bookingId: booking.id,
          pitchId: pitch.id,
          startAt,
          endAt,
          status: BookingSlotStatus.HOLD,
          isLinkedBlock: false,
        },
        ...linkedPitchIds.map((pid) => ({
          bookingId: booking.id,
          pitchId: pid,
          startAt,
          endAt,
          status: BookingSlotStatus.BLOCKED,
          isLinkedBlock: true,
        })),
      ];

      await tx.bookingSlot.createMany({ data: slotsData });

      const slots = await tx.bookingSlot.findMany({
        where: { bookingId: booking.id },
        include: {
          pitch: { select: { id: true, name: true, pitchType: true } },
        },
        orderBy: [{ isLinkedBlock: "asc" }, { pitch: { name: "asc" } }],
      });

      return {
        booking: {
          ...booking,
          pitch: {
            id: pitch.id,
            name: pitch.name,
            pitchType: pitch.pitchType,
            surface: pitch.surface,
            complex: {
              id: pitch.complex.id,
              name: pitch.complex.name,
              address: pitch.complex.address,
              district: pitch.complex.district,
            },
          },
          slots,
        },
        pricingBreakdown: breakdown,
        holdMinutes: HOLD_MINUTES,
      };
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isSlotConflictError(err)) {
      throw new AppError(
        409,
        "Khung giờ này (hoặc sân ghép liên quan) vừa có người giữ chỗ hoặc đã được đặt",
        "SLOT_ALREADY_TAKEN",
      );
    }
    throw err;
  }
}

export async function listMyBookings(
  userId: string,
  query: ListMyBookingsQuery,
) {
  await releaseExpiredHolds();

  const where: Prisma.BookingWhereInput = {
    userId,
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        pitch: {
          select: {
            id: true,
            name: true,
            pitchType: true,
            complex: {
              select: { id: true, name: true, address: true, district: true },
            },
          },
        },
        slots: {
          select: {
            pitchId: true,
            status: true,
            isLinkedBlock: true,
            pitch: { select: { name: true } },
          },
          orderBy: { isLinkedBlock: "asc" },
        },
      },
    }),
    prisma.booking.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getBookingById(
  bookingId: string,
  requester: { id: string; role: UserRole },
) {
  await releaseExpiredHolds();

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      pitch: {
        include: {
          complex: {
            select: {
              id: true,
              ownerId: true,
              name: true,
              address: true,
              district: true,
              openTime: true,
              closeTime: true,
            },
          },
        },
      },
      slots: {
        include: {
          pitch: { select: { id: true, name: true, pitchType: true } },
        },
        orderBy: [{ isLinkedBlock: "asc" }, { pitch: { name: "asc" } }],
      },
      payments: { orderBy: { createdAt: "desc" } },
      match: { select: { id: true, matchType: true, status: true } },
    },
  });

  if (!booking) {
    throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
  }

  const canView =
    booking.userId === requester.id ||
    booking.pitch.complex.ownerId === requester.id ||
    requester.role === UserRole.ADMIN;

  if (!canView) {
    throw new AppError(
      403,
      "Bạn không có quyền xem đơn đặt sân này",
      "FORBIDDEN",
    );
  }

  return booking;
}

export async function cancelHoldBooking(bookingId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, userId: true, status: true },
    });

    if (!booking) {
      throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
    }
    if (booking.userId !== userId) {
      throw new AppError(
        403,
        "Bạn không có quyền hủy đơn đặt sân này",
        "FORBIDDEN",
      );
    }
    if (booking.status !== BookingStatus.HOLD) {
      throw new AppError(
        400,
        "Chỉ có thể hủy trực tiếp đơn đang ở trạng thái giữ chỗ (HOLD)",
        "INVALID_BOOKING_STATUS",
      );
    }

    const updated = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CANCELLED,
        holdExpiresAt: null,
      },
    });

    await tx.bookingSlot.updateMany({
      where: {
        bookingId: booking.id,
        status: { in: ACTIVE_SLOT_STATUSES },
      },
      data: { status: BookingSlotStatus.RELEASED },
    });

    return updated;
  });
}
