import { hash } from "bcryptjs";
import {
  ApprovalStatus,
  BookingSource,
  BookingStatus,
  MatchStatus,
  PickupPostStatus,
  Prisma,
  RefundStatus,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import { resolveGoogleMapsCoords } from "../../utils/google-maps";
import {
  parseTimeToMinutes,
  toVnDateString,
  vnDateTimeFromMinutes,
} from "../../utils/vn-time";
import {
  createNotificationInTx,
  emitNotification,
} from "../notifications/notifications.emitter";
import type {
  AdminCreateComplexInput,
  AdminCreatePitchInput,
  AdminCreateUserInput,
  AdminListBookingsQuery,
  AdminListComplexesQuery,
  AdminListMatchesQuery,
  AdminListUsersQuery,
  AdminReplacePricingRulesInput,
  AdminUpdateBookingRefundInput,
  AdminUpdateComplexInput,
  AdminUpdatePitchInput,
  AdminUpdateUserInput,
} from "./admin.schema";

const DAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export async function getAdminOverview() {
  const todayVn = toVnDateString(new Date());
  const monthStartStr = `${todayVn.slice(0, 7)}-01`;
  const todayStart = vnDateTimeFromMinutes(todayVn, 0);
  const todayEnd = vnDateTimeFromMinutes(todayVn, 1440);
  const monthStart = vnDateTimeFromMinutes(monthStartStr, 0);

  const [
    totalUsers,
    totalPlayers,
    totalOwners,
    totalAdmins,
    suspendedUsers,
    totalComplexes,
    pendingComplexes,
    approvedComplexes,
    rejectedComplexes,
    totalPitches,
    totalMatches,
    activeMatches,
    totalBookings,
    todayBookings,
    revenueAgg,
    pendingComplexList,
    recentBookings,
    recentMatches,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: UserRole.USER } }),
    prisma.user.count({ where: { role: UserRole.OWNER } }),
    prisma.user.count({ where: { role: UserRole.ADMIN } }),
    prisma.user.count({ where: { status: UserStatus.SUSPENDED } }),
    prisma.pitchComplex.count(),
    prisma.pitchComplex.count({
      where: { approvalStatus: ApprovalStatus.PENDING },
    }),
    prisma.pitchComplex.count({
      where: { approvalStatus: ApprovalStatus.APPROVED },
    }),
    prisma.pitchComplex.count({
      where: { approvalStatus: ApprovalStatus.REJECTED },
    }),
    prisma.pitch.count(),
    prisma.match.count(),
    prisma.match.count({
      where: {
        status: {
          in: [
            MatchStatus.LOOKING_FOR_OPPONENT,
            MatchStatus.SCHEDULED,
            MatchStatus.IN_PROGRESS,
          ],
        },
      },
    }),
    prisma.booking.count(),
    prisma.booking.count({
      where: {
        startAt: { lt: todayEnd },
        endAt: { gt: todayStart },
        status: { notIn: [BookingStatus.CANCELLED, BookingStatus.EXPIRED] },
      },
    }),
    prisma.booking.aggregate({
      where: {
        createdAt: { gte: monthStart },
        source: { not: BookingSource.OWNER_BLOCK },
        status: {
          in: [
            BookingStatus.CONFIRMED,
            BookingStatus.CHECKED_IN,
            BookingStatus.COMPLETED,
          ],
        },
      },
      _sum: { totalAmount: true },
    }),
    prisma.pitchComplex.findMany({
      where: { approvalStatus: ApprovalStatus.PENDING },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        _count: { select: { pitches: true } },
      },
    }),
    prisma.booking.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
        pitch: {
          select: {
            name: true,
            complex: { select: { name: true, district: true } },
          },
        },
      },
    }),
    prisma.match.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        hostTeam: { select: { name: true } },
        opponentTeam: { select: { name: true } },
        booking: {
          select: {
            startAt: true,
            pitch: {
              select: {
                name: true,
                complex: { select: { name: true, district: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return {
    metrics: {
      totalUsers,
      totalPlayers,
      totalOwners,
      totalAdmins,
      suspendedUsers,
      totalComplexes,
      pendingComplexes,
      approvedComplexes,
      rejectedComplexes,
      totalPitches,
      totalMatches,
      activeMatches,
      totalBookings,
      todayBookings,
      revenueThisMonth: revenueAgg._sum.totalAmount ?? 0,
    },
    pendingComplexList,
    recentBookings,
    recentMatches,
  };
}

export async function listAdminComplexes(query: AdminListComplexesQuery) {
  const where: Prisma.PitchComplexWhereInput = {
    ...(query.status ? { approvalStatus: query.status } : {}),
    ...(query.district
      ? { district: { contains: query.district, mode: "insensitive" } }
      : {}),
    ...(query.ownerId ? { ownerId: query.ownerId } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { address: { contains: query.search, mode: "insensitive" } },
            { district: { contains: query.search, mode: "insensitive" } },
            {
              owner: {
                fullName: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              owner: {
                email: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.pitchComplex.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: [{ approvalStatus: "asc" }, { createdAt: "desc" }],
      include: {
        owner: {
          select: { id: true, fullName: true, email: true, phone: true },
        },
        pitches: {
          orderBy: [{ pitchType: "asc" }, { name: "asc" }],
          include: {
            pricingRules: { orderBy: { startTime: "asc" } },
            childLinks: {
              include: {
                childPitch: {
                  select: { id: true, name: true, pitchType: true },
                },
              },
            },
            parentLinks: {
              include: {
                parentPitch: {
                  select: { id: true, name: true, pitchType: true },
                },
              },
            },
            _count: { select: { pricingRules: true, bookings: true } },
          },
        },
      },
    }),
    prisma.pitchComplex.count({ where }),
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

export async function updateAdminComplexApproval(
  complexId: string,
  approvalStatus: ApprovalStatus,
) {
  const existing = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
    select: { id: true },
  });
  if (!existing) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }
  return prisma.pitchComplex.update({
    where: { id: complexId },
    data: { approvalStatus },
  });
}

export async function updateAdminComplex(
  complexId: string,
  input: AdminUpdateComplexInput,
) {
  const current = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
  });
  if (!current) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }
  const nextOpen = input.openTime ?? current.openTime;
  const nextClose = input.closeTime ?? current.closeTime;
  if (parseTimeToMinutes(nextOpen) >= parseTimeToMinutes(nextClose)) {
    throw new AppError(
      400,
      "Giờ đóng cửa phải lớn hơn giờ mở cửa",
      "INVALID_OPERATING_HOURS",
    );
  }
  if (input.ownerId !== undefined) {
    const nextOwner = await prisma.user.findUnique({
      where: { id: input.ownerId },
      select: { id: true, role: true, status: true },
    });
    if (!nextOwner) {
      throw new AppError(404, "Không tìm thấy chủ sân đã chọn", "NOT_FOUND");
    }
    if (nextOwner.role !== UserRole.OWNER) {
      throw new AppError(
        400,
        "Người quản lý cụm sân phải có vai trò Chủ sân (OWNER)",
        "INVALID_OWNER_ROLE",
      );
    }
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
      ...(input.ownerId !== undefined ? { ownerId: input.ownerId } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.district !== undefined ? { district: input.district } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(nextLat !== undefined ? { lat: nextLat } : {}),
      ...(nextLng !== undefined ? { lng: nextLng } : {}),
      ...(input.openTime !== undefined ? { openTime: input.openTime } : {}),
      ...(input.closeTime !== undefined ? { closeTime: input.closeTime } : {}),
    },
  });
}

export async function createAdminComplex(input: AdminCreateComplexInput) {
  if (
    parseTimeToMinutes(input.openTime) >= parseTimeToMinutes(input.closeTime)
  ) {
    throw new AppError(
      400,
      "Giờ đóng cửa phải lớn hơn giờ mở cửa",
      "INVALID_OPERATING_HOURS",
    );
  }

  const owner = await prisma.user.findUnique({
    where: { id: input.ownerId },
    select: { id: true, role: true },
  });
  if (!owner) {
    throw new AppError(404, "Không tìm thấy chủ sân đã chọn", "NOT_FOUND");
  }
  if (owner.role !== UserRole.OWNER) {
    throw new AppError(
      400,
      "Người quản lý cụm sân phải có vai trò Chủ sân (OWNER)",
      "INVALID_OWNER_ROLE",
    );
  }

  const seenNames = new Set<string>();
  for (const p of input.pitches) {
    const key = p.name.trim().toLowerCase();
    if (seenNames.has(key)) {
      throw new AppError(
        400,
        `Tên sân "${p.name}" bị trùng trong cụm sân`,
        "DUPLICATE_PITCH_NAME",
      );
    }
    seenNames.add(key);
  }

  const pitchMetaByName = new Map(
    input.pitches.map((p) => [p.name.trim().toLowerCase(), p]),
  );
  for (const p of input.pitches) {
    for (const childName of p.childNames) {
      const child = pitchMetaByName.get(childName.trim().toLowerCase());
      if (!child) {
        throw new AppError(
          400,
          `Sân con "${childName}" của "${p.name}" không tồn tại trong danh sách sân`,
          "INVALID_CHILD_PITCH",
        );
      }
      if (child.pitchType >= p.pitchType) {
        throw new AppError(
          400,
          `Sân con "${child.name}" (sân ${child.pitchType}) phải nhỏ hơn sân cha "${p.name}" (sân ${p.pitchType})`,
          "INVALID_PITCH_LINK_HIERARCHY",
        );
      }
    }
  }

  let resolvedLat = input.lat;
  let resolvedLng = input.lng;
  if (input.googleMapsUrl) {
    const resolved = await resolveGoogleMapsCoords(input.googleMapsUrl);
    if (!resolved) {
      throw new AppError(
        400,
        "Không lấy được tọa độ từ link Google Maps. Hãy dán link chia sẻ đầy đủ hoặc link maps.app.goo.gl hợp lệ.",
        "INVALID_GOOGLE_MAPS_URL",
      );
    }
    resolvedLat = resolved.lat;
    resolvedLng = resolved.lng;
  }

  return prisma.$transaction(async (tx) => {
    const complex = await tx.pitchComplex.create({
      data: {
        ownerId: input.ownerId,
        name: input.name,
        description: input.description,
        address: input.address,
        district: input.district,
        city: input.city,
        lat: resolvedLat,
        lng: resolvedLng,
        openTime: input.openTime,
        closeTime: input.closeTime,
        amenities: input.amenities,
        imageUrls: [],
        approvalStatus: input.approvalStatus,
      },
    });

    const createdByName = new Map<string, { id: string; pitchType: number }>();

    for (const p of input.pitches) {
      const createdPitch = await tx.pitch.create({
        data: {
          complexId: complex.id,
          name: p.name.trim(),
          pitchType: p.pitchType,
          surface: p.surface,
          isActive: p.isActive,
        },
      });
      createdByName.set(p.name.trim().toLowerCase(), {
        id: createdPitch.id,
        pitchType: createdPitch.pitchType,
      });

      const defaultPrice =
        p.pitchType === 5 ? 250000 : p.pitchType === 7 ? 450000 : 800000;
      const price = p.pricePerHour ?? defaultPrice;
      await tx.pitchPricingRule.create({
        data: {
          pitchId: createdPitch.id,
          dayOfWeek: [0, 1, 2, 3, 4, 5, 6],
          startTime: input.openTime,
          endTime: input.closeTime,
          pricePerHour: price,
          label: "Giá mặc định",
        },
      });
    }

    for (const p of input.pitches) {
      const parent = createdByName.get(p.name.trim().toLowerCase());
      if (!parent || p.childNames.length === 0) continue;
      const uniqueChildIds = Array.from(
        new Set(
          p.childNames
            .map((name) => createdByName.get(name.trim().toLowerCase())?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      if (uniqueChildIds.length > 0) {
        await tx.pitchLink.createMany({
          data: uniqueChildIds.map((childPitchId) => ({
            parentPitchId: parent.id,
            childPitchId,
          })),
        });
      }
    }

    return tx.pitchComplex.findUniqueOrThrow({
      where: { id: complex.id },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        pitches: {
          orderBy: [{ pitchType: "asc" }, { name: "asc" }],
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
        },
      },
    });
  });
}

export async function createAdminPitch(
  complexId: string,
  input: AdminCreatePitchInput,
) {
  const complex = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
    select: { id: true, openTime: true, closeTime: true },
  });
  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const pitch = await tx.pitch.create({
        data: {
          complexId,
          name: input.name,
          pitchType: input.pitchType,
          surface: input.surface,
          isActive: input.isActive,
        },
      });
      const defaultPrice =
        input.pitchType === 5 ? 250000 : input.pitchType === 7 ? 450000 : 800000;
      await tx.pitchPricingRule.create({
        data: {
          pitchId: pitch.id,
          dayOfWeek: [0, 1, 2, 3, 4, 5, 6],
          startTime: complex.openTime,
          endTime: complex.closeTime,
          pricePerHour: input.pricePerHour ?? defaultPrice,
          label: "Giá mặc định",
        },
      });
      return pitch;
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

export async function updateAdminPitch(
  pitchId: string,
  input: AdminUpdatePitchInput,
) {
  const current = await prisma.pitch.findUnique({
    where: { id: pitchId },
    include: {
      childLinks: {
        include: { childPitch: { select: { pitchType: true } } },
      },
      parentLinks: {
        include: { parentPitch: { select: { pitchType: true } } },
      },
    },
  });
  if (!current) {
    throw new AppError(404, "Không tìm thấy sân", "NOT_FOUND");
  }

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

  return prisma.pitch.update({
    where: { id: pitchId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.pitchType !== undefined ? { pitchType: input.pitchType } : {}),
      ...(input.surface !== undefined ? { surface: input.surface } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export async function replaceAdminPitchLinks(
  pitchId: string,
  childPitchIds: string[],
) {
  const parent = await prisma.pitch.findUnique({
    where: { id: pitchId },
    select: { id: true, complexId: true, pitchType: true, name: true },
  });
  if (!parent) {
    throw new AppError(404, "Không tìm thấy sân", "NOT_FOUND");
  }

  const uniqueIds = Array.from(new Set(childPitchIds));
  if (uniqueIds.includes(pitchId)) {
    throw new AppError(
      400,
      "Không thể tự liên kết sân với chính nó",
      "SELF_LINK_NOT_ALLOWED",
    );
  }

  if (uniqueIds.length > 0) {
    const children = await prisma.pitch.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, name: true, complexId: true, pitchType: true },
    });
    if (children.length !== uniqueIds.length) {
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
          `Sân "${child.name}" không thuộc cùng cụm sân`,
          "CROSS_COMPLEX_LINK_NOT_ALLOWED",
        );
      }
      if (child.pitchType >= parent.pitchType) {
        throw new AppError(
          400,
          `Sân con "${child.name}" (sân ${child.pitchType}) phải nhỏ hơn sân cha "${parent.name}" (sân ${parent.pitchType})`,
          "INVALID_PITCH_LINK_HIERARCHY",
        );
      }
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.pitchLink.deleteMany({ where: { parentPitchId: pitchId } });
    if (uniqueIds.length > 0) {
      await tx.pitchLink.createMany({
        data: uniqueIds.map((childPitchId) => ({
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

export async function replaceAdminPricingRules(
  pitchId: string,
  input: AdminReplacePricingRulesInput,
) {
  const pitch = await prisma.pitch.findUnique({
    where: { id: pitchId },
    select: { id: true },
  });
  if (!pitch) {
    throw new AppError(404, "Không tìm thấy sân", "NOT_FOUND");
  }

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

export async function deleteAdminPitch(pitchId: string) {
  const pitch = await prisma.pitch.findUnique({
    where: { id: pitchId },
    select: { id: true, name: true },
  });
  if (!pitch) {
    throw new AppError(404, "Không tìm thấy sân", "NOT_FOUND");
  }
  const bookingCount = await prisma.booking.count({ where: { pitchId } });
  if (bookingCount > 0) {
    throw new AppError(
      409,
      `Không thể xóa sân "${pitch.name}" vì đã có ${bookingCount} đơn đặt sân. Hãy tạm ngưng sân này thay vì xóa.`,
      "PITCH_HAS_BOOKINGS",
    );
  }
  await prisma.pitch.delete({ where: { id: pitchId } });
  return { id: pitch.id, name: pitch.name };
}

export async function deleteAdminComplex(complexId: string) {
  const complex = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
    select: { id: true, name: true },
  });
  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }

  const bookingCount = await prisma.booking.count({
    where: { pitch: { complexId } },
  });
  if (bookingCount > 0) {
    throw new AppError(
      409,
      `Không thể xóa cụm sân "${complex.name}" vì đã có ${bookingCount} đơn đặt sân liên quan. Hãy tạm ngưng các sân con nếu muốn ngừng nhận lịch.`,
      "COMPLEX_HAS_BOOKINGS",
    );
  }

  await prisma.pitchComplex.delete({ where: { id: complexId } });
  return { id: complex.id, name: complex.name };
}

export async function listAdminUsers(query: AdminListUsersQuery) {
  const where: Prisma.UserWhereInput = {
    ...(query.role ? { role: query.role } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { fullName: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
            { phone: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        status: true,
        createdAt: true,
        playerProfile: {
          select: {
            skillLevel: true,
            preferredPositions: true,
            reliabilityScore: true,
            homeArea: true,
          },
        },
        _count: {
          select: {
            ownedComplexes: true,
            bookings: true,
            teamMemberships: true,
            createdMatches: true,
          },
        },
      },
    }),
    prisma.user.count({ where }),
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

export async function createAdminUser(input: AdminCreateUserInput) {
  const existingEmail = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existingEmail) {
    throw new AppError(409, "Email này đã tồn tại", "EMAIL_EXISTS");
  }
  if (input.phone) {
    const existingPhone = await prisma.user.findUnique({
      where: { phone: input.phone },
      select: { id: true },
    });
    if (existingPhone) {
      throw new AppError(409, "Số điện thoại này đã tồn tại", "PHONE_EXISTS");
    }
  }

  const passwordHash = await hash(input.password, 10);
  return prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      passwordHash,
      role: input.role,
      status: UserStatus.ACTIVE,
      ...(input.role === UserRole.USER
        ? { playerProfile: { create: {} } }
        : {}),
    },
    select: {
      id: true,
      email: true,
      phone: true,
      fullName: true,
      role: true,
      status: true,
      createdAt: true,
    },
  });
}

export async function updateAdminUser(
  userId: string,
  adminId: string,
  input: AdminUpdateUserInput,
) {
  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      playerProfile: { select: { reliabilityScore: true } },
      _count: { select: { ownedComplexes: true } },
    },
  });
  if (!target) {
    throw new AppError(404, "Không tìm thấy người dùng", "NOT_FOUND");
  }

  if (
    input.role !== undefined &&
    input.role !== UserRole.OWNER &&
    target._count.ownedComplexes > 0
  ) {
    throw new AppError(
      409,
      `Chủ sân này đang quản lý ${target._count.ownedComplexes} cụm sân. Hãy chuyển chủ sân cho các cụm sân trước khi đổi vai trò.`,
      "OWNER_HAS_COMPLEXES",
    );
  }

  if (input.phone && input.phone !== target.phone) {
    const existingPhone = await prisma.user.findUnique({
      where: { phone: input.phone },
      select: { id: true },
    });
    if (existingPhone && existingPhone.id !== target.id) {
      throw new AppError(
        409,
        "Số điện thoại này đã được tài khoản khác sử dụng",
        "PHONE_EXISTS",
      );
    }
  }

  if (target.id === adminId) {
    if (input.status === UserStatus.SUSPENDED) {
      throw new AppError(
        400,
        "Không thể tự tạm khóa tài khoản admin đang đăng nhập",
        "CANNOT_SUSPEND_SELF",
      );
    }
    if (input.role && input.role !== UserRole.ADMIN) {
      throw new AppError(
        400,
        "Không thể tự hạ quyền tài khoản admin đang đăng nhập",
        "CANNOT_DEMOTE_SELF",
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    if (input.reliabilityScore !== undefined) {
      const currentScore = target.playerProfile?.reliabilityScore ?? 100;
      const delta = input.reliabilityScore - currentScore;
      await tx.playerProfile.upsert({
        where: { userId: target.id },
        update: { reliabilityScore: input.reliabilityScore },
        create: {
          userId: target.id,
          reliabilityScore: input.reliabilityScore,
        },
      });
      if (delta !== 0) {
        await tx.reliabilityLog.create({
          data: {
            userId: target.id,
            delta,
            reason:
              input.reliabilityReason?.trim() || "ADMIN_ADJUSTMENT",
          },
        });
      }
    }

    return tx.user.update({
      where: { id: target.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        status: true,
        playerProfile: {
          select: { reliabilityScore: true, skillLevel: true },
        },
      },
    });
  });
}

export async function deleteAdminUser(userId: string, adminId: string) {
  if (userId === adminId) {
    throw new AppError(
      400,
      "Không thể tự xóa tài khoản admin đang đăng nhập",
      "CANNOT_DELETE_SELF",
    );
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      _count: {
        select: {
          ownedComplexes: true,
          bookings: true,
          createdMatches: true,
          captainedTeams: true,
        },
      },
    },
  });
  if (!target) {
    throw new AppError(404, "Không tìm thấy người dùng", "NOT_FOUND");
  }

  if (target._count.ownedComplexes > 0) {
    throw new AppError(
      409,
      `Không thể xóa "${target.fullName}" vì đang quản lý ${target._count.ownedComplexes} cụm sân. Hãy chuyển chủ sân cho các cụm sân đó trước.`,
      "OWNER_HAS_COMPLEXES",
    );
  }

  if (
    target._count.bookings > 0 ||
    target._count.createdMatches > 0 ||
    target._count.captainedTeams > 0
  ) {
    throw new AppError(
      409,
      `Không thể xóa tài khoản "${target.fullName}" vì đã có dữ liệu đơn đặt sân, kèo đấu hoặc đang làm đội trưởng. Hãy dùng chức năng Khóa tài khoản thay thế.`,
      "USER_HAS_ACTIVE_DATA",
    );
  }

  await prisma.user.delete({ where: { id: target.id } });
  return { id: target.id, email: target.email, fullName: target.fullName };
}

export async function listAdminMatches(query: AdminListMatchesQuery) {
  const where: Prisma.MatchWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.mode ? { mode: query.mode } : {}),
    ...(query.search
      ? {
          OR: [
            {
              hostTeam: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              opponentTeam: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              creator: {
                fullName: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              booking: {
                pitch: {
                  complex: {
                    name: { contains: query.search, mode: "insensitive" },
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.match.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        creator: { select: { id: true, fullName: true, email: true } },
        hostTeam: { select: { id: true, name: true } },
        opponentTeam: { select: { id: true, name: true } },
        booking: {
          select: {
            id: true,
            bookingCode: true,
            startAt: true,
            endAt: true,
            status: true,
            pitch: {
              select: {
                name: true,
                pitchType: true,
                complex: {
                  select: { id: true, name: true, district: true },
                },
              },
            },
          },
        },
        pickupPost: {
          select: {
            id: true,
            status: true,
            approvedCount: true,
            totalNeeded: true,
            feePerPlayer: true,
          },
        },
        _count: { select: { requests: true } },
      },
    }),
    prisma.match.count({ where }),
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

export async function updateAdminMatchStatus(
  matchId: string,
  status: MatchStatus,
) {
  return prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: matchId },
      include: { pickupPost: { select: { id: true, status: true } } },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo bóng", "NOT_FOUND");
    }

    if (match.status === MatchStatus.COMPLETED && status !== MatchStatus.COMPLETED) {
      throw new AppError(
        400,
        "Không thể đổi trạng thái của kèo đã hoàn thành",
        "MATCH_ALREADY_COMPLETED",
      );
    }
    if (match.status === MatchStatus.CANCELLED && status !== MatchStatus.CANCELLED) {
      throw new AppError(
        400,
        "Không thể đổi trạng thái của kèo đã hủy",
        "MATCH_ALREADY_CANCELLED",
      );
    }
    if (
      match.status === MatchStatus.LOOKING_FOR_OPPONENT &&
      status === MatchStatus.COMPLETED
    ) {
      throw new AppError(
        400,
        "Kèo đang tìm đối thủ chưa thể đánh dấu hoàn thành",
        "MATCH_NO_OPPONENT",
      );
    }

    const updated = await tx.match.update({
      where: { id: match.id },
      data: { status },
    });

    if (
      (status === MatchStatus.CANCELLED || status === MatchStatus.COMPLETED) &&
      match.pickupPost &&
      match.pickupPost.status !== PickupPostStatus.CLOSED
    ) {
      await tx.pickupPost.update({
        where: { id: match.pickupPost.id },
        data: { status: PickupPostStatus.CLOSED },
      });
    }

    return updated;
  });
}

export async function listAdminBookings(query: AdminListBookingsQuery) {
  const where: Prisma.BookingWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.source ? { source: query.source } : {}),
    ...(query.refundStatus ? { refundStatus: query.refundStatus } : {}),
    ...(query.complexId ? { pitch: { complexId: query.complexId } } : {}),
    ...(query.date
      ? {
          startAt: { lt: vnDateTimeFromMinutes(query.date, 1440) },
          endAt: { gt: vnDateTimeFromMinutes(query.date, 0) },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { bookingCode: { contains: query.search, mode: "insensitive" } },
            { guestName: { contains: query.search, mode: "insensitive" } },
            { guestPhone: { contains: query.search, mode: "insensitive" } },
            {
              user: {
                fullName: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              user: {
                phone: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              user: {
                email: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              pitch: {
                complex: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        pitch: {
          select: {
            id: true,
            name: true,
            pitchType: true,
            complex: { select: { id: true, name: true, district: true } },
          },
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

export async function updateAdminBookingRefund(
  bookingId: string,
  input: AdminUpdateBookingRefundInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${bookingId}::uuid FOR UPDATE`;

    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: {
        pitch: { include: { complex: { select: { name: true } } } },
      },
    });
    if (!booking) {
      throw new AppError(404, "Không tìm thấy đơn đặt sân", "NOT_FOUND");
    }
    if (booking.status !== BookingStatus.CANCELLED) {
      throw new AppError(
        400,
        "Chỉ xử lý hoàn tiền cho đơn đã hủy",
        "BOOKING_NOT_CANCELLED",
      );
    }
    if (booking.refundStatus !== RefundStatus.PENDING) {
      throw new AppError(
        400,
        "Đơn này không còn ở trạng thái chờ hoàn tiền",
        "REFUND_NOT_PENDING",
      );
    }

    const noteSuffix = input.note?.trim()
      ? `${booking.cancelReason ? `${booking.cancelReason} | ` : ""}Admin: ${input.note.trim()}`
      : booking.cancelReason;

    const updated = await tx.booking.update({
      where: { id: booking.id },
      data: {
        refundStatus: input.refundStatus,
        refundedAt:
          input.refundStatus === RefundStatus.COMPLETED ? new Date() : null,
        cancelReason: noteSuffix,
      },
    });

    const notification = await createNotificationInTx(tx, {
      userId: booking.userId,
      type:
        input.refundStatus === RefundStatus.COMPLETED
          ? "BOOKING_REFUNDED"
          : "BOOKING_REFUND_REJECTED",
      title:
        input.refundStatus === RefundStatus.COMPLETED
          ? "Đã hoàn tiền cọc"
          : "Từ chối hoàn tiền cọc",
      body:
        input.refundStatus === RefundStatus.COMPLETED
          ? `Admin đã hoàn ${booking.refundAmount.toLocaleString("vi-VN")}đ (${booking.refundPercent}%) cho đơn ${booking.bookingCode} tại ${booking.pitch.complex.name}.`
          : `Yêu cầu hoàn tiền đơn ${booking.bookingCode} bị từ chối.${input.note?.trim() ? ` Lý do: ${input.note.trim()}` : ""}`,
      data: { bookingId: booking.id, bookingCode: booking.bookingCode },
    });

    return { booking: updated, notification };
  });

  emitNotification(result.notification);
  return result.booking;
}
