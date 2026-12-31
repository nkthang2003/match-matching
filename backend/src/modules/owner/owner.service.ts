import crypto from "crypto";
import {
  ApprovalStatus,
  BookingSlotStatus,
  BookingSource,
  BookingStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  RefundStatus,
  UserRole,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import { resolveGoogleMapsCoords } from "../../utils/google-maps";
import {
  calculatePriceForRange,
  getVnDayOfWeek,
  getVnMinutesOfDay,
  parseTimeToMinutes,
  toVnDateString,
  vnDateTimeFromMinutes,
} from "../../utils/vn-time";
import {
  ACTIVE_SLOT_STATUSES,
  generateBookingCode,
  getRelatedPitchIds,
  isSlotConflictError,
  releaseExpiredHolds,
} from "../bookings/bookings.service";
import {
  createNotificationInTx,
  emitNotification,
} from "../notifications/notifications.emitter";
import type {
  CollectPaymentInput,
  CreateComplexInput,
  CreateManualBookingInput,
  CreatePitchInput,
  ListOwnerBookingsQuery,
  OwnerRevenueQuery,
  ReplacePitchLinksInput,
  ReplacePricingRulesInput,
  UpdateComplexInput,
  UpdatePitchInput,
} from "./owner.schema";

interface Requester {
  id: string;
  role: UserRole;
}

const DAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

async function assertComplexOwnership(complexId: string, requester: Requester) {
  const complex = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
  });
  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && complex.ownerId !== requester.id) {
    throw new AppError(
      403,
      "Bạn không có quyền quản lý cụm sân này",
      "FORBIDDEN",
    );
  }
  return complex;
}

async function assertPitchOwnership(pitchId: string, requester: Requester) {
  const pitch = await prisma.pitch.findUnique({
    where: { id: pitchId },
    include: {
      complex: true,
      childLinks: {
        include: { childPitch: { select: { id: true, pitchType: true } } },
      },
      parentLinks: {
        include: { parentPitch: { select: { id: true, pitchType: true } } },
      },
    },
  });
  if (!pitch) {
    throw new AppError(404, "Không tìm thấy sân", "NOT_FOUND");
  }
  if (
    requester.role !== UserRole.ADMIN &&
    pitch.complex.ownerId !== requester.id
  ) {
    throw new AppError(403, "Bạn không có quyền quản lý sân này", "FORBIDDEN");
  }
  return pitch;
}

export async function listOwnerComplexes(requester: Requester) {
  const complexes = await prisma.pitchComplex.findMany({
    where: requester.role === UserRole.ADMIN ? {} : { ownerId: requester.id },
    orderBy: { createdAt: "desc" },
    include: {
      pitches: {
        orderBy: [{ pitchType: "asc" }, { name: "asc" }],
        include: {
          pricingRules: { orderBy: { startTime: "asc" } },
          childLinks: {
            include: {
              childPitch: { select: { id: true, name: true, pitchType: true } },
            },
          },
          parentLinks: {
            include: {
              parentPitch: {
                select: { id: true, name: true, pitchType: true },
              },
            },
          },
        },
      },
    },
  });

  return complexes.map((complex) => ({
    ...complex,
    pitches: complex.pitches.map((p) => ({
      id: p.id,
      name: p.name,
      pitchType: p.pitchType,
      surface: p.surface,
      isActive: p.isActive,
      pricingRules: p.pricingRules,
      childPitches: p.childLinks.map((l) => l.childPitch),
      parentPitches: p.parentLinks.map((l) => l.parentPitch),
    })),
  }));
}

export async function createOwnerComplex(
  ownerId: string,
  input: CreateComplexInput,
) {
  if (
    parseTimeToMinutes(input.openTime) >= parseTimeToMinutes(input.closeTime)
  ) {
    throw new AppError(
      400,
      "Giờ đóng cửa phải lớn hơn giờ mở cửa",
      "INVALID_OPERATING_HOURS",
    );
  }

  let lat = input.lat;
  let lng = input.lng;
  if (input.googleMapsUrl) {
    const resolved = await resolveGoogleMapsCoords(input.googleMapsUrl);
    if (!resolved) {
      throw new AppError(
        400,
        "Không lấy được tọa độ từ link Google Maps. Hãy dán link chia sẻ đầy đủ hoặc link maps.app.goo.gl hợp lệ.",
        "INVALID_GOOGLE_MAPS_URL",
      );
    }
    lat = resolved.lat;
    lng = resolved.lng;
  }

  return prisma.pitchComplex.create({
    data: {
      ownerId,
      name: input.name,
      description: input.description,
      address: input.address,
      district: input.district,
      city: input.city,
      lat: lat ?? 10.8231,
      lng: lng ?? 106.6297,
      openTime: input.openTime,
      closeTime: input.closeTime,
      amenities: input.amenities,
      imageUrls: input.imageUrls,
      approvalStatus: ApprovalStatus.PENDING,
    },
  });
}

export async function updateOwnerComplex(
  complexId: string,
  requester: Requester,
  input: UpdateComplexInput,
) {
  const current = await assertComplexOwnership(complexId, requester);
  const nextOpen = input.openTime ?? current.openTime;
  const nextClose = input.closeTime ?? current.closeTime;
  if (parseTimeToMinutes(nextOpen) >= parseTimeToMinutes(nextClose)) {
    throw new AppError(
      400,
      "Giờ đóng cửa phải lớn hơn giờ mở cửa",
      "INVALID_OPERATING_HOURS",
    );
  }

  let nextLat = input.lat;
  let nextLng = input.lng;
  if (input.googleMapsUrl) {
    const resolved = await resolveGoogleMapsCoords(input.googleMapsUrl);
    if (!resolved) {
      throw new AppError(
        400,
        "Không lấy được tọa độ từ link Google Maps. Hãy dán link chia sẻ đầy đủ hoặc link maps.app.goo.gl hợp lệ.",
        "INVALID_GOOGLE_MAPS_URL",
      );
    }
    nextLat = resolved.lat;
    nextLng = resolved.lng;
  }

  return prisma.pitchComplex.update({
    where: { id: complexId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.district !== undefined ? { district: input.district } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(nextLat !== undefined ? { lat: nextLat } : {}),
      ...(nextLng !== undefined ? { lng: nextLng } : {}),
      ...(input.openTime !== undefined ? { openTime: input.openTime } : {}),
      ...(input.closeTime !== undefined ? { closeTime: input.closeTime } : {}),
      ...(input.amenities !== undefined ? { amenities: input.amenities } : {}),
      ...(input.imageUrls !== undefined ? { imageUrls: input.imageUrls } : {}),
    },
  });
}

export async function createPitch(
  complexId: string,
  requester: Requester,
  input: CreatePitchInput,
) {
  await assertComplexOwnership(complexId, requester);
  try {
    return await prisma.pitch.create({
      data: {
        complexId,
        name: input.name,
        pitchType: input.pitchType,
        surface: input.surface,
        isActive: input.isActive,
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(
        409,
        "Tên sân đã tồn tại trong cụm sân này",
        "PITCH_NAME_EXISTS",
      );
    }
    throw err;
  }
}

export async function updatePitch(
  pitchId: string,
  requester: Requester,
  input: UpdatePitchInput,
) {
  const current = await assertPitchOwnership(pitchId, requester);

  if (input.pitchType !== undefined && input.pitchType !== current.pitchType) {
    const invalidChild = current.childLinks.some(
      (l) => l.childPitch.pitchType >= input.pitchType!,
    );
    const invalidParent = current.parentLinks.some(
      (l) => l.parentPitch.pitchType <= input.pitchType!,
    );
    if (invalidChild || invalidParent) {
      throw new AppError(
        400,
        "Không thể đổi loại sân do xung đột với liên kết sân ghép hiện có. Hãy gỡ liên kết trước.",
        "PITCH_LINK_TYPE_CONFLICT",
      );
    }
  }

  try {
    return await prisma.pitch.update({
      where: { id: pitchId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.pitchType !== undefined
          ? { pitchType: input.pitchType }
          : {}),
        ...(input.surface !== undefined ? { surface: input.surface } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(
        409,
        "Tên sân đã tồn tại trong cụm sân này",
        "PITCH_NAME_EXISTS",
      );
    }
    throw err;
  }
}

export async function replacePricingRules(
  pitchId: string,
  requester: Requester,
  input: ReplacePricingRulesInput,
) {
  await assertPitchOwnership(pitchId, requester);

  const normalized = input.rules.map((rule) => {
    const startMin = parseTimeToMinutes(rule.startTime);
    const endMin = parseTimeToMinutes(rule.endTime);
    if (endMin <= startMin) {
      throw new AppError(
        400,
        `Khung giá ${rule.startTime}–${rule.endTime} không hợp lệ (giờ kết thúc phải lớn hơn giờ bắt đầu)`,
        "INVALID_PRICING_RANGE",
      );
    }
    return {
      dayOfWeek: Array.from(new Set(rule.dayOfWeek)).sort((a, b) => a - b),
      startTime: rule.startTime,
      endTime: rule.endTime,
      startMin,
      endMin,
      pricePerHour: rule.pricePerHour,
      label: rule.label ?? null,
    };
  });

  // Kiểm tra chồng lấn theo từng thứ trong tuần
  for (let day = 0; day <= 6; day++) {
    const dayRules = normalized
      .filter((r) => r.dayOfWeek.includes(day))
      .sort((a, b) => a.startMin - b.startMin);

    for (let i = 1; i < dayRules.length; i++) {
      if (dayRules[i].startMin < dayRules[i - 1].endMin) {
        throw new AppError(
          400,
          `Khung giá thứ ${DAY_LABELS[day]} bị chồng lấn (${dayRules[i - 1].startTime}–${dayRules[i - 1].endTime} và ${dayRules[i].startTime}–${dayRules[i].endTime})`,
          "PRICING_RULE_OVERLAP",
        );
      }
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.pitchPricingRule.deleteMany({ where: { pitchId } });
    await tx.pitchPricingRule.createMany({
      data: normalized.map((r) => ({
        pitchId,
        dayOfWeek: r.dayOfWeek,
        startTime: r.startTime,
        endTime: r.endTime,
        pricePerHour: r.pricePerHour,
        label: r.label,
      })),
    });
    return tx.pitchPricingRule.findMany({
      where: { pitchId },
      orderBy: { startTime: "asc" },
    });
  });
}

export async function replacePitchLinks(
  pitchId: string,
  requester: Requester,
  input: ReplacePitchLinksInput,
) {
  const parent = await assertPitchOwnership(pitchId, requester);
  const childPitchIds = Array.from(new Set(input.childPitchIds));

  if (childPitchIds.includes(pitchId)) {
    throw new AppError(
      400,
      "Không thể tự liên kết sân với chính nó",
      "SELF_LINK_NOT_ALLOWED",
    );
  }

  if (childPitchIds.length > 0) {
    const children = await prisma.pitch.findMany({
      where: { id: { in: childPitchIds } },
      select: { id: true, name: true, complexId: true, pitchType: true },
    });
    if (children.length !== childPitchIds.length) {
      throw new AppError(
        404,
        "Một hoặc nhiều sân con không tồn tại",
        "CHILD_PITCH_NOT_FOUND",
      );
    }
    for (const child of children) {
      if (child.complexId !== parent.complexId) {
        throw new AppError(
          400,
          `Sân ${child.name} không thuộc cùng cụm sân`,
          "CROSS_COMPLEX_LINK_NOT_ALLOWED",
        );
      }
      // Loại sân con luôn nhỏ hơn sân cha -> tự động chặn tạo vòng lặp
      if (child.pitchType >= parent.pitchType) {
        throw new AppError(
          400,
          `Sân con (${child.name}, sân ${child.pitchType}) phải nhỏ hơn sân cha (sân ${parent.pitchType})`,
          "INVALID_PITCH_LINK_HIERARCHY",
        );
      }
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.pitchLink.deleteMany({ where: { parentPitchId: pitchId } });
    if (childPitchIds.length > 0) {
      await tx.pitchLink.createMany({
        data: childPitchIds.map((childPitchId) => ({
          parentPitchId: pitchId,
          childPitchId,
        })),
      });
    }
    return tx.pitch.findUniqueOrThrow({
      where: { id: pitchId },
      include: {
        childLinks: {
          include: {
            childPitch: { select: { id: true, name: true, pitchType: true } },
          },
        },
        parentLinks: {
          include: {
            parentPitch: { select: { id: true, name: true, pitchType: true } },
          },
        },
      },
    });
  });
}

export async function listOwnerBookings(
  requester: Requester,
  query: ListOwnerBookingsQuery,
) {
  await releaseExpiredHolds();

  if (query.complexId) {
    await assertComplexOwnership(query.complexId, requester);
  }

  const where: Prisma.BookingWhereInput = {
    pitch: {
      ...(query.complexId ? { complexId: query.complexId } : {}),
      ...(requester.role === UserRole.ADMIN
        ? {}
        : { complex: { ownerId: requester.id } }),
    },
    ...(query.status ? { status: query.status } : {}),
    ...(query.date
      ? {
          startAt: { lt: vnDateTimeFromMinutes(query.date, 1440) },
          endAt: { gt: vnDateTimeFromMinutes(query.date, 0) },
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { startAt: "desc" },
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
        pitch: {
          select: {
            id: true,
            name: true,
            pitchType: true,
            complex: { select: { id: true, name: true } },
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
        payments: { orderBy: { createdAt: "desc" } },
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

export async function createManualBooking(
  requester: Requester,
  input: CreateManualBookingInput,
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
              ownerId: true,
              name: true,
              openTime: true,
              closeTime: true,
            },
          },
          pricingRules: true,
        },
      });

      if (!pitch || !pitch.isActive) {
        throw new AppError(
          404,
          "Không tìm thấy sân khả dụng",
          "PITCH_NOT_FOUND",
        );
      }
      if (
        requester.role !== UserRole.ADMIN &&
        pitch.complex.ownerId !== requester.id
      ) {
        throw new AppError(
          403,
          "Bạn không có quyền thao tác trên sân này",
          "FORBIDDEN",
        );
      }

      if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
        throw new AppError(400, "Thời gian không hợp lệ", "INVALID_TIME_RANGE");
      }
      if (endAt.getTime() <= startAt.getTime()) {
        throw new AppError(
          400,
          "Giờ kết thúc phải lớn hơn giờ bắt đầu",
          "INVALID_TIME_RANGE",
        );
      }

      const isAligned =
        startAt.getUTCMinutes() % 30 === 0 &&
        startAt.getUTCSeconds() === 0 &&
        endAt.getUTCMinutes() % 30 === 0 &&
        endAt.getUTCSeconds() === 0;
      if (!isAligned) {
        throw new AppError(
          400,
          "Khung giờ phải chẵn theo mốc 30 phút (:00 hoặc :30)",
          "MISALIGNED_TIME_SLOT",
        );
      }

      const durationMin = Math.round(
        (endAt.getTime() - startAt.getTime()) / 60000,
      );
      const maxMin = input.source === BookingSource.OWNER_BLOCK ? 720 : 240;
      if (durationMin < 30 || durationMin > maxMin) {
        throw new AppError(
          400,
          `Thời lượng phải từ 30 phút đến ${maxMin} phút`,
          "INVALID_DURATION",
        );
      }

      const startMin = getVnMinutesOfDay(startAt);
      const endMin = startMin + durationMin;
      if (endMin > 1440) {
        throw new AppError(
          400,
          "Chưa hỗ trợ đặt/khóa sân vắt qua 00:00",
          "CROSS_DAY_BOOKING_NOT_SUPPORTED",
        );
      }
      if (
        startMin < parseTimeToMinutes(pitch.complex.openTime) ||
        endMin > parseTimeToMinutes(pitch.complex.closeTime)
      ) {
        throw new AppError(
          400,
          `Khung giờ nằm ngoài giờ mở cửa (${pitch.complex.openTime}–${pitch.complex.closeTime})`,
          "OUTSIDE_OPERATING_HOURS",
        );
      }

      const totalAmount =
        input.source === BookingSource.WALK_IN
          ? calculatePriceForRange(pitch.pricingRules, startAt, endAt)
              .totalAmount
          : 0;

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

      const booking = await tx.booking.create({
        data: {
          bookingCode: generateBookingCode(startAt),
          userId: requester.id,
          pitchId: pitch.id,
          source: input.source,
          startAt,
          endAt,
          totalAmount,
          depositAmount: 0,
          status: BookingStatus.CONFIRMED,
          qrToken: crypto.randomBytes(24).toString("base64url"),
          guestName: input.guestName,
          guestPhone: input.guestPhone,
          note: input.note,
        },
      });

      const primarySlotStatus =
        input.source === BookingSource.OWNER_BLOCK
          ? BookingSlotStatus.BLOCKED
          : BookingSlotStatus.CONFIRMED;

      await tx.bookingSlot.createMany({
        data: [
          {
            bookingId: booking.id,
            pitchId: pitch.id,
            startAt,
            endAt,
            status: primarySlotStatus,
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
        ],
      });

      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: {
          pitch: {
            select: {
              id: true,
              name: true,
              pitchType: true,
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
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (isSlotConflictError(err)) {
      throw new AppError(
        409,
        "Khung giờ này (hoặc sân ghép liên quan) đã có đơn đặt hoặc bị khóa",
        "SLOT_ALREADY_TAKEN",
      );
    }
    throw err;
  }
}

export async function cancelManualBooking(
  bookingId: string,
  requester: Requester,
) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${bookingId}::uuid FOR UPDATE`;

    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: {
        pitch: {
          include: {
            complex: { select: { id: true, ownerId: true, name: true } },
          },
        },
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
        "Bạn không có quyền quản lý đơn đặt sân này",
        "FORBIDDEN",
      );
    }
    if (
      booking.source !== BookingSource.OWNER_BLOCK &&
      booking.source !== BookingSource.WALK_IN
    ) {
      throw new AppError(
        400,
        "Chỉ có thể hủy trực tiếp lịch khóa sân hoặc đơn khách vãng lai tại đây",
        "CANNOT_CANCEL_ONLINE_BOOKING",
      );
    }
    if (
      booking.status !== BookingStatus.CONFIRMED &&
      booking.status !== BookingStatus.HOLD
    ) {
      throw new AppError(
        400,
        `Không thể hủy đơn ở trạng thái ${booking.status}`,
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

const COLLECT_METHOD_LABEL: Record<string, string> = {
  CASH: "tiền mặt",
  OTHER: "hình thức khác",
};

export async function collectRemainingPayment(
  bookingId: string,
  requester: Requester,
  input: CollectPaymentInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${bookingId}::uuid FOR UPDATE`;

    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: {
        pitch: {
          include: {
            complex: { select: { id: true, ownerId: true, name: true } },
          },
        },
        payments: {
          where: { status: PaymentStatus.SUCCEEDED },
          select: { amount: true },
        },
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
        "Bạn không có quyền thu tiền cho đơn đặt sân này",
        "FORBIDDEN",
      );
    }
    if (booking.source === BookingSource.OWNER_BLOCK) {
      throw new AppError(
        400,
        "Không thể thu tiền cho khung giờ khóa sân thủ công",
        "CANNOT_COLLECT_OWNER_BLOCK",
      );
    }
    if (
      booking.status !== BookingStatus.CONFIRMED &&
      booking.status !== BookingStatus.CHECKED_IN &&
      booking.status !== BookingStatus.COMPLETED
    ) {
      throw new AppError(
        400,
        `Không thể thu phần còn lại khi đơn ở trạng thái ${booking.status}`,
        "INVALID_BOOKING_STATUS",
      );
    }

    const currentPaid = booking.payments.reduce((sum, p) => sum + p.amount, 0);
    const remainingBefore = Math.max(0, booking.totalAmount - currentPaid);

    if (remainingBefore <= 0) {
      throw new AppError(
        409,
        "Đơn đặt sân này đã được thu đủ tiền",
        "ALREADY_PAID_IN_FULL",
      );
    }
    if (input.amount !== undefined && input.amount !== remainingBefore) {
      throw new AppError(
        400,
        `Phải thu đủ toàn bộ số tiền còn lại (${remainingBefore.toLocaleString("vi-VN")}đ) trong một lần`,
        "MUST_COLLECT_FULL_REMAINING",
      );
    }

    const collectAmount = remainingBefore;
    const prefix = input.method === PaymentProvider.CASH ? "CASH" : "OTHER";
    const payment = await tx.payment.create({
      data: {
        bookingId: booking.id,
        amount: collectAmount,
        provider: input.method,
        providerTxnId: `${prefix}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
        status: PaymentStatus.SUCCEEDED,
        paidAt: new Date(),
        rawPayload: {
          phase: "REMAINING_AT_PITCH",
          collectedBy: requester.id,
          ...(input.note ? { note: input.note } : {}),
        },
      },
    });

    const paidAmount = currentPaid + collectAmount;
    const remainingAmount = Math.max(0, booking.totalAmount - paidAmount);

    let notification: Awaited<ReturnType<typeof createNotificationInTx>> | null =
      null;
    if (booking.source === BookingSource.ONLINE) {
      const formattedAmount = collectAmount.toLocaleString("vi-VN");
      const methodText = COLLECT_METHOD_LABEL[input.method] ?? input.method;
      notification = await createNotificationInTx(tx, {
        userId: booking.userId,
        type: "BOOKING_PAYMENT_COLLECTED",
        title: "Đã xác nhận thanh toán đủ",
        body: `Chủ sân ${booking.pitch.complex.name} đã xác nhận thu đủ ${formattedAmount}đ (${methodText}) cho đơn ${booking.bookingCode}.`,
        data: { bookingId: booking.id, bookingCode: booking.bookingCode },
      });
    }

    const updatedBooking = await tx.booking.findUniqueOrThrow({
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
        payments: { orderBy: { createdAt: "desc" } },
      },
    });

    return {
      booking: updatedBooking,
      payment,
      paidAmount,
      remainingAmount,
      notification,
    };
  });

  if (result.notification) {
    emitNotification(result.notification);
  }

  return {
    booking: result.booking,
    payment: result.payment,
    paidAmount: result.paidAmount,
    remainingAmount: result.remainingAmount,
  };
}

function addDaysVnDateStr(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function isPeakSlot(dayOfWeek: number, minuteOfDay: number): boolean {
  // Giờ vàng: cả ngày T7/CN hoặc T2-T6 từ 17:00 đến 22:00
  if (dayOfWeek === 0 || dayOfWeek === 6) return true;
  return minuteOfDay >= 17 * 60 && minuteOfDay < 22 * 60;
}

const SHORT_WEEKDAY: Record<number, string> = {
  0: "CN",
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
};

export async function getOwnerRevenueReport(
  requester: Requester,
  query: OwnerRevenueQuery,
) {
  await releaseExpiredHolds();

  if (query.complexId) {
    await assertComplexOwnership(query.complexId, requester);
  }

  const todayStr = toVnDateString(new Date());
  let startDateStr: string;
  const endDateStr = todayStr;

  if (query.period === "day") {
    startDateStr = todayStr;
  } else if (query.period === "week") {
    startDateStr = addDaysVnDateStr(todayStr, -6);
  } else {
    startDateStr = `${todayStr.slice(0, 7)}-01`;
  }

  // Biểu đồ: khi chọn "day" vẫn vẽ 7 ngày gần nhất để chủ sân so sánh xu hướng
  const chartStartDateStr =
    query.period === "day" ? addDaysVnDateStr(todayStr, -6) : startDateStr;

  const rangeStart = vnDateTimeFromMinutes(startDateStr, 0);
  const rangeEnd = vnDateTimeFromMinutes(endDateStr, 1440);
  const chartStart = vnDateTimeFromMinutes(chartStartDateStr, 0);

  const complexWhere: Prisma.PitchComplexWhereInput = {
    ...(query.complexId ? { id: query.complexId } : {}),
    ...(requester.role === UserRole.ADMIN ? {} : { ownerId: requester.id }),
  };

  const [complexes, bookingsInChart] = await Promise.all([
    prisma.pitchComplex.findMany({
      where: complexWhere,
      include: {
        pitches: {
          where: { isActive: true },
          select: { id: true, name: true, pitchType: true },
        },
      },
    }),
    prisma.booking.findMany({
      where: {
        source: { not: BookingSource.OWNER_BLOCK },
        pitch: { complex: complexWhere },
        startAt: { gte: chartStart, lt: rangeEnd },
      },
      include: {
        pitch: {
          select: {
            id: true,
            name: true,
            pitchType: true,
            complex: { select: { id: true, name: true } },
          },
        },
        slots: {
          where: {
            isLinkedBlock: false,
            status: {
              in: [
                BookingSlotStatus.CONFIRMED,
                BookingSlotStatus.CHECKED_IN,
              ],
            },
          },
          select: { startAt: true, endAt: true },
        },
        payments: {
          where: { status: PaymentStatus.SUCCEEDED },
          select: { amount: true, provider: true, paidAt: true },
        },
      },
    }),
  ]);

  const validStatuses = new Set<BookingStatus>([
    BookingStatus.CONFIRMED,
    BookingStatus.CHECKED_IN,
    BookingStatus.COMPLETED,
  ]);

  const rangeBookings = bookingsInChart.filter(
    (b) => b.startAt >= rangeStart && b.startAt < rangeEnd,
  );

  let collectedRevenue = 0;
  let grossBookingValue = 0;
  let outstandingAmount = 0;
  let totalBookings = 0;
  let cancelledBookings = 0;
  let refundPendingAmount = 0;

  const paymentMethodMap = new Map<string, number>();
  const pitchStatsMap = new Map<
    string,
    {
      pitchId: string;
      pitchName: string;
      complexName: string;
      pitchType: number;
      bookingCount: number;
      bookedMinutes: number;
      revenue: number;
    }
  >();

  let peakBookedSlots = 0;
  let normalBookedSlots = 0;

  for (const b of rangeBookings) {
    if (b.status === BookingStatus.CANCELLED) {
      cancelledBookings += 1;
      if (b.refundStatus === RefundStatus.PENDING) {
        refundPendingAmount += b.refundAmount;
      }
      continue;
    }
    if (!validStatuses.has(b.status)) continue;

    totalBookings += 1;
    grossBookingValue += b.totalAmount;

    const paid = b.payments.reduce((sum, p) => sum + p.amount, 0);
    collectedRevenue += paid;
    outstandingAmount += Math.max(0, b.totalAmount - paid);

    for (const p of b.payments) {
      paymentMethodMap.set(
        p.provider,
        (paymentMethodMap.get(p.provider) ?? 0) + p.amount,
      );
    }

    const durationMin = Math.max(
      0,
      Math.round((b.endAt.getTime() - b.startAt.getTime()) / 60000),
    );
    const existing = pitchStatsMap.get(b.pitch.id) ?? {
      pitchId: b.pitch.id,
      pitchName: b.pitch.name,
      complexName: b.pitch.complex.name,
      pitchType: b.pitch.pitchType,
      bookingCount: 0,
      bookedMinutes: 0,
      revenue: 0,
    };
    existing.bookingCount += 1;
    existing.bookedMinutes += durationMin;
    existing.revenue += b.totalAmount;
    pitchStatsMap.set(b.pitch.id, existing);

    // Đếm slot 30 phút rơi vào giờ vàng vs giờ thường
    const slotCount = Math.max(1, Math.round(durationMin / 30));
    const dayOfWeek = getVnDayOfWeek(toVnDateString(b.startAt));
    const startMin = getVnMinutesOfDay(b.startAt);
    for (let i = 0; i < slotCount; i += 1) {
      if (isPeakSlot(dayOfWeek, startMin + i * 30)) {
        peakBookedSlots += 1;
      } else {
        normalBookedSlots += 1;
      }
    }
  }

  // Tính tổng năng lực slot 30 phút trong kỳ cho các sân đang hoạt động
  const periodDays: string[] = [];
  let cursor = startDateStr;
  while (cursor <= endDateStr) {
    periodDays.push(cursor);
    cursor = addDaysVnDateStr(cursor, 1);
  }

  let peakCapacitySlots = 0;
  let normalCapacitySlots = 0;
  for (const complex of complexes) {
    const pitchCount = complex.pitches.length;
    if (pitchCount === 0) continue;
    const openMin = parseTimeToMinutes(complex.openTime);
    const closeMin = parseTimeToMinutes(complex.closeTime);
    for (const dayStr of periodDays) {
      const dow = getVnDayOfWeek(dayStr);
      for (let m = openMin; m + 30 <= closeMin; m += 30) {
        if (isPeakSlot(dow, m)) {
          peakCapacitySlots += pitchCount;
        } else {
          normalCapacitySlots += pitchCount;
        }
      }
    }
  }

  const pct = (booked: number, cap: number) =>
    cap > 0 ? Math.min(100, Math.round((booked / cap) * 1000) / 10) : 0;

  // Chuỗi biểu đồ doanh thu
  const series: Array<{
    key: string;
    label: string;
    subLabel: string;
    collectedRevenue: number;
    grossRevenue: number;
    bookingCount: number;
  }> = [];

  if (query.period === "month") {
    const dayMap = new Map<
      string,
      { collected: number; gross: number; count: number }
    >();
    for (const b of rangeBookings) {
      if (!validStatuses.has(b.status)) continue;
      const dStr = toVnDateString(b.startAt);
      const curr = dayMap.get(dStr) ?? { collected: 0, gross: 0, count: 0 };
      curr.collected += b.payments.reduce((sum, p) => sum + p.amount, 0);
      curr.gross += b.totalAmount;
      curr.count += 1;
      dayMap.set(dStr, curr);
    }

    const totalDays = periodDays.length;
    for (let i = 0; i < totalDays; i += 7) {
      const chunk = periodDays.slice(i, Math.min(i + 7, totalDays));
      let collected = 0;
      let gross = 0;
      let count = 0;
      for (const d of chunk) {
        const entry = dayMap.get(d);
        if (entry) {
          collected += entry.collected;
          gross += entry.gross;
          count += entry.count;
        }
      }
      const firstDay = chunk[0].slice(8, 10);
      const lastDay = chunk[chunk.length - 1].slice(8, 10);
      series.push({
        key: chunk[0],
        label: `T${Math.floor(i / 7) + 1}`,
        subLabel: `${firstDay}–${lastDay}`,
        collectedRevenue: collected,
        grossRevenue: gross,
        bookingCount: count,
      });
    }
  } else {
    let dayCursor = chartStartDateStr;
    const dayBuckets = new Map<
      string,
      { collected: number; gross: number; count: number }
    >();
    while (dayCursor <= endDateStr) {
      dayBuckets.set(dayCursor, { collected: 0, gross: 0, count: 0 });
      dayCursor = addDaysVnDateStr(dayCursor, 1);
    }
    for (const b of bookingsInChart) {
      if (!validStatuses.has(b.status)) continue;
      const dStr = toVnDateString(b.startAt);
      const bucket = dayBuckets.get(dStr);
      if (!bucket) continue;
      bucket.collected += b.payments.reduce((sum, p) => sum + p.amount, 0);
      bucket.gross += b.totalAmount;
      bucket.count += 1;
    }
    for (const [dStr, bucket] of dayBuckets.entries()) {
      const dow = getVnDayOfWeek(dStr);
      series.push({
        key: dStr,
        label: SHORT_WEEKDAY[dow] ?? dStr.slice(8, 10),
        subLabel: `${dStr.slice(8, 10)}/${dStr.slice(5, 7)}`,
        collectedRevenue: bucket.collected,
        grossRevenue: bucket.gross,
        bookingCount: bucket.count,
      });
    }
  }

  const totalTopRevenue = Array.from(pitchStatsMap.values()).reduce(
    (sum, p) => sum + p.revenue,
    0,
  );
  const topPitches = Array.from(pitchStatsMap.values())
    .sort((a, b) =>
      b.bookingCount !== a.bookingCount
        ? b.bookingCount - a.bookingCount
        : b.revenue - a.revenue,
    )
    .slice(0, 5)
    .map((p) => ({
      pitchId: p.pitchId,
      pitchName: p.pitchName,
      complexName: p.complexName,
      pitchType: p.pitchType,
      bookingCount: p.bookingCount,
      bookedHours: Math.round((p.bookedMinutes / 60) * 10) / 10,
      revenue: p.revenue,
      sharePercent:
        totalTopRevenue > 0
          ? Math.round((p.revenue / totalTopRevenue) * 1000) / 10
          : 0,
    }));

  const paymentBreakdown = Array.from(paymentMethodMap.entries())
    .map(([provider, amount]) => ({
      provider,
      amount,
      percent:
        collectedRevenue > 0
          ? Math.round((amount / collectedRevenue) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    period: query.period,
    range: { startDate: startDateStr, endDate: endDateStr },
    summary: {
      collectedRevenue,
      grossBookingValue,
      outstandingAmount,
      totalBookings,
      cancelledBookings,
      refundPendingAmount,
    },
    occupancy: {
      peakRate: pct(peakBookedSlots, peakCapacitySlots),
      peakBookedSlots,
      peakCapacitySlots,
      normalRate: pct(normalBookedSlots, normalCapacitySlots),
      normalBookedSlots,
      normalCapacitySlots,
      overallRate: pct(
        peakBookedSlots + normalBookedSlots,
        peakCapacitySlots + normalCapacitySlots,
      ),
    },
    paymentBreakdown,
    series,
    topPitches,
  };
}
