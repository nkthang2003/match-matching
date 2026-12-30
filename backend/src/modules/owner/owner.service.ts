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
import { resolveGoogleMapsCoords } from "../../utils/google-maps";
import {
  calculatePriceForRange,
  getVnMinutesOfDay,
  parseTimeToMinutes,
  vnDateTimeFromMinutes,
} from "../../utils/vn-time";
import {
  ACTIVE_SLOT_STATUSES,
  generateBookingCode,
  getRelatedPitchIds,
  isSlotConflictError,
  releaseExpiredHolds,
} from "../bookings/bookings.service";
import type {
  CreateComplexInput,
  CreateManualBookingInput,
  CreatePitchInput,
  ListOwnerBookingsQuery,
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
