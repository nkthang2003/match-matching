import {
  createNotificationInTx,
  createNotificationsInTx,
  emitNotification,
  emitNotifications,
} from "../notifications/notifications.emitter";

import crypto from "crypto";
import {
  ApprovalStatus,
  BookingSlotStatus,
  BookingSource,
  BookingStatus,
  PaymentProvider,
  PaymentStatus,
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
import type {
  CheckInBookingInput,
  HoldBookingInput,
  ListMyBookingsQuery,
  MockConfirmPaymentInput,
  PayBookingInput,
} from "./bookings.schema";

const HOLD_MINUTES = 10;
const DEPOSIT_RATE = 0.3;

export const ACTIVE_SLOT_STATUSES: BookingSlotStatus[] = [
  BookingSlotStatus.HOLD,
  BookingSlotStatus.PENDING_CONFIRM,
  BookingSlotStatus.CONFIRMED,
  BookingSlotStatus.CHECKED_IN,
  BookingSlotStatus.BLOCKED,
];

export function generateBookingCode(startAt: Date): string {
  const datePart = toVnDateString(startAt).replaceAll("-", "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `PM-${datePart}-${suffix}`;
}

export function isSlotConflictError(err: unknown): boolean {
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
 * Tìm toàn bộ sân liên đới theo hướng dọc (cha & con), không lan ngang sang anh em.
 */
export async function getRelatedPitchIds(
  tx: Prisma.TransactionClient,
  targetPitchId: string,
): Promise<string[]> {
  const related = new Set<string>();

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
 * Giải phóng các đơn HOLD quá hạn, đồng bộ Booking -> EXPIRED,
 * BookingSlot -> RELEASED và Payment PENDING -> FAILED.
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

  const candidates = await db.booking.findMany({
    where,
    select: { id: true },
  });
  if (candidates.length === 0) return 0;

  const candidateIds = candidates.map((b) => b.id);
  await db.booking.updateMany({
    where: {
      id: { in: candidateIds },
      status: BookingStatus.HOLD,
      holdExpiresAt: { not: null, lte: now },
    },
    data: {
      status: BookingStatus.EXPIRED,
      holdExpiresAt: null,
    },
  });

  // Chỉ giải phóng slot của những đơn thực sự đã chuyển sang EXPIRED (tránh đụng đơn vừa confirm)
  const expired = await db.booking.findMany({
    where: { id: { in: candidateIds }, status: BookingStatus.EXPIRED },
    select: { id: true },
  });
  if (expired.length === 0) return 0;

  const expiredIds = expired.map((b) => b.id);
  await db.bookingSlot.updateMany({
    where: {
      bookingId: { in: expiredIds },
      status: { in: ACTIVE_SLOT_STATUSES },
    },
    data: { status: BookingSlotStatus.RELEASED },
  });
  await db.payment.updateMany({
    where: { bookingId: { in: expiredIds }, status: PaymentStatus.PENDING },
    data: {
      status: PaymentStatus.FAILED,
      rawPayload: { reason: "HOLD_EXPIRED" },
    },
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

      for (const pid of affectedPitchIds) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${pid}::text, 0))`;
      }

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
    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${bookingId}::uuid FOR UPDATE`;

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

    await tx.payment.updateMany({
      where: { bookingId: booking.id, status: PaymentStatus.PENDING },
      data: {
        status: PaymentStatus.FAILED,
        rawPayload: { reason: "BOOKING_CANCELLED" },
      },
    });

    return updated;
  });
}

export async function initiateBookingPayment(
  bookingId: string,
  userId: string,
  input: PayBookingInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "bookings" WHERE id = ${bookingId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
    }

    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        bookingCode: true,
        userId: true,
        status: true,
        depositAmount: true,
        holdExpiresAt: true,
      },
    });

    if (!booking) {
      throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
    }
    if (booking.userId !== userId) {
      throw new AppError(
        403,
        "Bạn không có quyền thanh toán đơn này",
        "FORBIDDEN",
      );
    }

    if (
      booking.status === BookingStatus.HOLD &&
      booking.holdExpiresAt &&
      booking.holdExpiresAt.getTime() <= Date.now()
    ) {
      await tx.booking.update({
        where: { id: booking.id },
        data: { status: BookingStatus.EXPIRED, holdExpiresAt: null },
      });
      await tx.bookingSlot.updateMany({
        where: { bookingId: booking.id, status: { in: ACTIVE_SLOT_STATUSES } },
        data: { status: BookingSlotStatus.RELEASED },
      });
      await tx.payment.updateMany({
        where: { bookingId: booking.id, status: PaymentStatus.PENDING },
        data: {
          status: PaymentStatus.FAILED,
          rawPayload: { reason: "HOLD_EXPIRED" },
        },
      });
      return { expired: true as const };
    }

    if (booking.status !== BookingStatus.HOLD) {
      throw new AppError(
        400,
        "Đơn đặt sân không ở trạng thái chờ thanh toán (HOLD)",
        "INVALID_BOOKING_STATUS",
      );
    }

    if (booking.depositAmount <= 0) {
      throw new AppError(
        400,
        "Đơn đặt sân không có khoản tiền cọc cần thanh toán",
        "INVALID_PAYMENT_AMOUNT",
      );
    }

    const existingPending = await tx.payment.findFirst({
      where: {
        bookingId: booking.id,
        provider: input.provider,
        status: PaymentStatus.PENDING,
        amount: booking.depositAmount,
      },
      orderBy: { createdAt: "desc" },
    });

    const payment =
      existingPending ??
      (await tx.payment.create({
        data: {
          bookingId: booking.id,
          amount: booking.depositAmount,
          provider: input.provider,
          providerTxnId: `PMTXN-${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
          status: PaymentStatus.PENDING,
        },
      }));

    return {
      expired: false as const,
      reused: Boolean(existingPending),
      payment,
      booking,
    };
  });

  if (result.expired) {
    throw new AppError(
      409,
      "Thời gian giữ chỗ đã hết hạn, vui lòng chọn lại khung giờ",
      "HOLD_EXPIRED",
    );
  }

  return {
    payment: result.payment,
    booking: result.booking,
    reused: result.reused,
    paymentInstructions: {
      provider: result.payment.provider,
      amount: result.payment.amount,
      transferContent: result.booking.bookingCode,
      ...(result.payment.provider === PaymentProvider.VIETQR
        ? {
            qrPayload: `VIETQR|PITCHMATCH|${result.booking.bookingCode}|${result.payment.amount}`,
          }
        : {}),
      mockConfirmEndpoint: `/api/v1/bookings/payments/${result.payment.id}/mock-confirm`,
    },
  };
}

export async function confirmMockPayment(
  paymentId: string,
  requester: { id: string; role: UserRole },
  input: MockConfirmPaymentInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const initial = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { id: true, bookingId: true },
    });
    if (!initial) {
      throw new AppError(
        404,
        "Không tìm thấy giao dịch thanh toán",
        "NOT_FOUND",
      );
    }

    // Khóa dòng booking trước khi kiểm tra trạng thái để không đua với cron nhả chỗ
    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${initial.bookingId}::uuid FOR UPDATE`;

    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    const booking = await tx.booking.findUnique({
      where: { id: initial.bookingId },
      include: {
        pitch: {
          include: {
            complex: { select: { id: true, name: true, ownerId: true } },
          },
        },
        slots: {
          include: {
            pitch: { select: { id: true, name: true, pitchType: true } },
          },
          orderBy: [{ isLinkedBlock: "asc" }, { pitch: { name: "asc" } }],
        },
      },
    });

    if (!payment || !booking) {
      throw new AppError(
        404,
        "Không tìm thấy giao dịch hoặc đơn đặt sân",
        "NOT_FOUND",
      );
    }

    if (booking.userId !== requester.id && requester.role !== UserRole.ADMIN) {
      throw new AppError(
        403,
        "Bạn không có quyền xác nhận giao dịch này",
        "FORBIDDEN",
      );
    }

    if (payment.status === PaymentStatus.SUCCEEDED) {
      return {
        kind: "ALREADY_PROCESSED" as const,
        payment,
        booking,
      };
    }

    if (payment.status !== PaymentStatus.PENDING) {
      throw new AppError(
        400,
        "Giao dịch không còn ở trạng thái chờ xử lý (PENDING)",
        "PAYMENT_NOT_PENDING",
      );
    }

    const now = new Date();

    if (input.outcome === "FAILED") {
      const failedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          rawPayload: {
            mock: true,
            outcome: "FAILED",
            note: input.note ?? null,
          },
        },
      });
      return {
        kind: "FAILED" as const,
        payment: failedPayment,
        booking,
      };
    }

    const isHoldExpired =
      booking.status === BookingStatus.HOLD &&
      booking.holdExpiresAt !== null &&
      booking.holdExpiresAt.getTime() <= now.getTime();

    if (booking.status !== BookingStatus.HOLD || isHoldExpired) {
      if (isHoldExpired) {
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: BookingStatus.EXPIRED, holdExpiresAt: null },
        });
        await tx.bookingSlot.updateMany({
          where: {
            bookingId: booking.id,
            status: { in: ACTIVE_SLOT_STATUSES },
          },
          data: { status: BookingSlotStatus.RELEASED },
        });
        await tx.payment.updateMany({
          where: {
            bookingId: booking.id,
            id: { not: payment.id },
            status: PaymentStatus.PENDING,
          },
          data: {
            status: PaymentStatus.FAILED,
            rawPayload: { reason: "HOLD_EXPIRED" },
          },
        });
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.REFUNDED,
          paidAt: now,
          rawPayload: {
            mock: true,
            outcome: "SUCCEEDED",
            refundReason: isHoldExpired ? "HOLD_EXPIRED" : "BOOKING_NOT_HOLD",
            previousBookingStatus: booking.status,
          },
        },
      });

      const notification = await createNotificationInTx(tx, {
        userId: booking.userId,
        type: "PAYMENT_REFUNDED",
        title: "Giao dịch đã được đánh dấu hoàn tiền",
        body: `Đơn ${booking.bookingCode} đã hết hạn hoặc bị hủy trước khi thanh toán hoàn tất.`,
        data: { bookingId: booking.id, paymentId: payment.id },
      });

      return { kind: "AUTO_REFUNDED" as const, notification };
    }

    const confirmedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.SUCCEEDED,
        paidAt: now,
        rawPayload: {
          mock: true,
          outcome: "SUCCEEDED",
          note: input.note ?? null,
        },
      },
    });

    await tx.payment.updateMany({
      where: {
        bookingId: booking.id,
        id: { not: payment.id },
        status: PaymentStatus.PENDING,
      },
      data: {
        status: PaymentStatus.FAILED,
        rawPayload: { reason: "REPLACED_BY_SUCCEEDED_PAYMENT" },
      },
    });

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: BookingStatus.CONFIRMED,
        holdExpiresAt: null,
      },
    });

    // Chuyển slot chính sang CONFIRMED; giữ nguyên slot khóa chéo là BLOCKED
    await tx.bookingSlot.updateMany({
      where: {
        bookingId: booking.id,
        isLinkedBlock: false,
        status: BookingSlotStatus.HOLD,
      },
      data: { status: BookingSlotStatus.CONFIRMED },
    });

    const notifications = await createNotificationsInTx(tx, [
      {
        userId: booking.userId,
        type: "BOOKING_CONFIRMED",
        title: "Đặt sân thành công",
        body: `Đơn ${booking.bookingCode} tại ${booking.pitch.name} - ${booking.pitch.complex.name} đã được xác nhận.`,
        data: { bookingId: booking.id, bookingCode: booking.bookingCode },
      },
      {
        userId: booking.pitch.complex.ownerId,
        type: "NEW_BOOKING",
        title: "Có đơn đặt sân mới",
        body: `Đơn ${booking.bookingCode} (${booking.pitch.name}) vừa thanh toán cọc ${confirmedPayment.amount.toLocaleString("vi-VN")}đ.`,
        data: { bookingId: booking.id, bookingCode: booking.bookingCode },
      },
    ]);

    const refreshedBooking = await tx.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: {
        pitch: {
          include: {
            complex: {
              select: { id: true, name: true, address: true, district: true },
            },
          },
        },
        slots: {
          include: {
            pitch: { select: { id: true, name: true, pitchType: true } },
          },
          orderBy: [{ isLinkedBlock: "asc" }, { pitch: { name: "asc" } }],
        },
      },
    });

    return {
      kind: "SUCCEEDED" as const,
      payment: confirmedPayment,
      booking: refreshedBooking,
      notifications,
    };
  });

  if (result.kind === "AUTO_REFUNDED") {
    emitNotification(result.notification);
    throw new AppError(
      409,
      "Đơn giữ chỗ đã hết hạn hoặc bị hủy trước khi thanh toán xong. Giao dịch đã được tự động đánh dấu hoàn tiền.",
      "HOLD_EXPIRED_REFUNDED",
    );
  }

  if (result.kind === "SUCCEEDED") {
    emitNotifications(result.notifications);
  }

  return {
    payment: result.payment,
    booking: result.booking,
    alreadyProcessed: result.kind === "ALREADY_PROCESSED",
  };
}

export async function checkInBooking(
  requester: { id: string; role: UserRole },
  input: CheckInBookingInput,
) {
  return prisma.$transaction(async (tx) => {
    const candidate = await tx.booking.findUnique({
      where: input.qrToken
        ? { qrToken: input.qrToken }
        : { bookingCode: input.bookingCode! },
      select: { id: true },
    });

    if (!candidate) {
      throw new AppError(
        404,
        "Không tìm thấy đơn đặt sân khớp mã QR",
        "NOT_FOUND",
      );
    }

    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${candidate.id}::uuid FOR UPDATE`;

    const booking = await tx.booking.findUnique({
      where: { id: candidate.id },
      include: {
        pitch: {
          include: {
            complex: { select: { id: true, name: true, ownerId: true } },
          },
        },
        user: { select: { id: true, fullName: true, phone: true } },
      },
    });

    if (!booking) {
      throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
    }

    if (
      requester.role !== UserRole.ADMIN &&
      booking.pitch.complex.ownerId !== requester.id
    ) {
      throw new AppError(
        403,
        "Bạn không phải chủ cụm sân của đơn đặt này",
        "FORBIDDEN",
      );
    }

    if (booking.source === BookingSource.OWNER_BLOCK) {
      throw new AppError(
        400,
        "Không thể check-in cho khung giờ khóa sân thủ công",
        "CANNOT_CHECK_IN_OWNER_BLOCK",
      );
    }

    if (booking.status === BookingStatus.CHECKED_IN) {
      throw new AppError(
        409,
        "Đơn này đã được check-in trước đó",
        "ALREADY_CHECKED_IN",
      );
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new AppError(
        400,
        `Không thể check-in đơn đang ở trạng thái ${booking.status}`,
        "INVALID_BOOKING_STATUS",
      );
    }

    await tx.booking.update({
      where: { id: booking.id },
      data: { status: BookingStatus.CHECKED_IN },
    });

    await tx.bookingSlot.updateMany({
      where: {
        bookingId: booking.id,
        isLinkedBlock: false,
        status: BookingSlotStatus.CONFIRMED,
      },
      data: { status: BookingSlotStatus.CHECKED_IN },
    });

    return tx.booking.findUniqueOrThrow({
      where: { id: booking.id },
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
        pitch: {
          include: {
            complex: { select: { id: true, name: true } },
          },
        },
        slots: {
          include: {
            pitch: { select: { id: true, name: true, pitchType: true } },
          },
          orderBy: [{ isLinkedBlock: "asc" }, { pitch: { name: "asc" } }],
        },
      },
    });
  });
}
