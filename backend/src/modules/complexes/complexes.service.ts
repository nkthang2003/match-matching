import crypto from "crypto";
import {
  ApprovalStatus,
  BookingSlotStatus,
  Prisma,
  ReviewTargetType,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import {
  findRuleForMinute,
  formatMinutesToHHmm,
  getVnDayOfWeek,
  parseTimeToMinutes,
  vnDateTimeFromMinutes,
} from "../../utils/vn-time";
import { releaseExpiredHolds } from "../bookings/bookings.service";
import type { AvailabilityQuery, ListComplexesQuery } from "./complexes.schema";

const ACTIVE_SLOT_STATUSES: BookingSlotStatus[] = [
  BookingSlotStatus.HOLD,
  BookingSlotStatus.PENDING_CONFIRM,
  BookingSlotStatus.CONFIRMED,
  BookingSlotStatus.CHECKED_IN,
  BookingSlotStatus.BLOCKED,
];

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const distance = 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
  return Math.round(distance * 100) / 100;
}

export async function listComplexes(query: ListComplexesQuery) {
  const where: Prisma.PitchComplexWhereInput = {
    approvalStatus: ApprovalStatus.APPROVED,
    ...(query.district
      ? { district: { contains: query.district, mode: "insensitive" } }
      : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { address: { contains: query.search, mode: "insensitive" } },
            { district: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(query.pitchType
      ? { pitches: { some: { pitchType: query.pitchType, isActive: true } } }
      : {}),
  };

  const hasCoords = query.lat !== undefined && query.lng !== undefined;
  const skip = (query.page - 1) * query.limit;

  const complexes = await prisma.pitchComplex.findMany({
    where,
    ...(hasCoords ? {} : { skip, take: query.limit }),
    orderBy: { createdAt: "desc" },
    include: {
      pitches: {
        where: { isActive: true },
        select: {
          pitchType: true,
          pricingRules: { select: { pricePerHour: true } },
        },
      },
    },
  });

  const total = hasCoords
    ? complexes.length
    : await prisma.pitchComplex.count({ where });

  const enriched = complexes.map((complex) => {
    const pitchTypes = Array.from(
      new Set(complex.pitches.map((p) => p.pitchType)),
    ).sort((a, b) => a - b);
    const prices = complex.pitches.flatMap((p) =>
      p.pricingRules.map((r) => r.pricePerHour),
    );
    const distanceKm = hasCoords
      ? haversineKm(query.lat!, query.lng!, complex.lat, complex.lng)
      : null;

    return {
      id: complex.id,
      name: complex.name,
      description: complex.description,
      address: complex.address,
      district: complex.district,
      city: complex.city,
      lat: complex.lat,
      lng: complex.lng,
      openTime: complex.openTime,
      closeTime: complex.closeTime,
      amenities: complex.amenities,
      imageUrls: complex.imageUrls,
      pitchCount: complex.pitches.length,
      pitchTypes,
      minPricePerHour: prices.length > 0 ? Math.min(...prices) : null,
      maxPricePerHour: prices.length > 0 ? Math.max(...prices) : null,
      distanceKm,
    };
  });

  const sorted = hasCoords
    ? enriched
        .sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
        .slice(skip, skip + query.limit)
    : enriched;

  const targetIds = sorted.map((c) => c.id);
  const ratings =
    targetIds.length > 0
      ? await prisma.review.groupBy({
          by: ["targetId"],
          where: {
            targetType: ReviewTargetType.COMPLEX,
            targetId: { in: targetIds },
          },
          _avg: { rating: true },
          _count: { _all: true },
        })
      : [];

  const ratingMap = new Map(
    ratings.map((r) => [
      r.targetId,
      {
        averageRating: r._avg.rating
          ? Math.round(r._avg.rating * 10) / 10
          : null,
        reviewCount: r._count._all,
      },
    ]),
  );

  return {
    items: sorted.map((item) => ({
      ...item,
      ...(ratingMap.get(item.id) ?? { averageRating: null, reviewCount: 0 }),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getComplexById(complexId: string) {
  const complex = await prisma.pitchComplex.findFirst({
    where: {
      id: complexId,
      approvalStatus: ApprovalStatus.APPROVED,
    },
    include: {
      owner: { select: { id: true, fullName: true } },
      pitches: {
        where: { isActive: true },
        orderBy: [{ pitchType: "asc" }, { name: "asc" }],
        include: {
          pricingRules: {
            orderBy: { startTime: "asc" },
          },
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

  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }

  const ratingAgg = await prisma.review.aggregate({
    where: {
      targetType: ReviewTargetType.COMPLEX,
      targetId: complex.id,
    },
    _avg: { rating: true },
    _count: { _all: true },
  });

  return {
    ...complex,
    pitches: complex.pitches.map((p) => ({
      id: p.id,
      name: p.name,
      pitchType: p.pitchType,
      surface: p.surface,
      pricingRules: p.pricingRules,
      childPitches: p.childLinks.map((l) => l.childPitch),
      parentPitches: p.parentLinks.map((l) => l.parentPitch),
    })),
    averageRating: ratingAgg._avg.rating
      ? Math.round(ratingAgg._avg.rating * 10) / 10
      : null,
    reviewCount: ratingAgg._count._all,
  };
}

export async function getComplexAvailability(
  complexId: string,
  query: AvailabilityQuery,
) {
  const complex = await prisma.pitchComplex.findFirst({
    where: {
      id: complexId,
      approvalStatus: ApprovalStatus.APPROVED,
    },
    select: {
      id: true,
      name: true,
      openTime: true,
      closeTime: true,
    },
  });

  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }

  const pitches = await prisma.pitch.findMany({
    where: {
      complexId: complex.id,
      isActive: true,
      ...(query.pitchType ? { pitchType: query.pitchType } : {}),
    },
    orderBy: [{ pitchType: "asc" }, { name: "asc" }],
    include: {
      pricingRules: true,
      childLinks: {
        include: { childPitch: { select: { id: true, name: true } } },
      },
      parentLinks: {
        include: { parentPitch: { select: { id: true, name: true } } },
      },
    },
  });

  const openMin = parseTimeToMinutes(complex.openTime);
  const closeMin = parseTimeToMinutes(complex.closeTime);
  const dayStart = vnDateTimeFromMinutes(query.date, openMin);
  const dayEnd = vnDateTimeFromMinutes(query.date, closeMin);
  const dayOfWeek = getVnDayOfWeek(query.date);
  const pitchIds = pitches.map((p) => p.id);

  if (pitchIds.length > 0) {
    await releaseExpiredHolds(prisma, {
      pitchIds,
      startAt: dayStart,
      endAt: dayEnd,
    });
  }

  const activeSlots =
    pitchIds.length > 0
      ? await prisma.bookingSlot.findMany({
          where: {
            pitchId: { in: pitchIds },
            status: { in: ACTIVE_SLOT_STATUSES },
            startAt: { lt: dayEnd },
            endAt: { gt: dayStart },
          },
          select: {
            bookingId: true,
            pitchId: true,
            startAt: true,
            endAt: true,
            status: true,
            isLinkedBlock: true,
          },
        })
      : [];

  const slotsByPitch = new Map<string, typeof activeSlots>();
  for (const s of activeSlots) {
    const list = slotsByPitch.get(s.pitchId) ?? [];
    list.push(s);
    slotsByPitch.set(s.pitchId, list);
  }

  const nowMs = Date.now();

  return {
    complex: {
      ...complex,
      date: query.date,
      timezone: "Asia/Ho_Chi_Minh",
      slotStepMinutes: 30,
    },
    pitches: pitches.map((pitch) => {
      const pitchOccupied = slotsByPitch.get(pitch.id) ?? [];
      const grid = [];

      for (let m = openMin; m + 30 <= closeMin; m += 30) {
        const slotStart = vnDateTimeFromMinutes(query.date, m);
        const slotEnd = vnDateTimeFromMinutes(query.date, m + 30);
        const sMs = slotStart.getTime();
        const eMs = slotEnd.getTime();

        const overlapping = pitchOccupied.filter(
          (o) => o.startAt.getTime() < eMs && o.endAt.getTime() > sMs,
        );
        const rule = findRuleForMinute(pitch.pricingRules, dayOfWeek, m);

        const primaryOverlap = overlapping.find((o) => !o.isLinkedBlock);
        const linkedOverlap = overlapping.find((o) => o.isLinkedBlock);

        let status: "AVAILABLE" | "BOOKED" | "BLOCKED_LINKED" | "PAST";
        let groupBookingId: string | null = null;
        if (sMs <= nowMs) {
          status = "PAST";
        } else if (primaryOverlap) {
          status = "BOOKED";
          groupBookingId = primaryOverlap.bookingId;
        } else if (linkedOverlap) {
          status = "BLOCKED_LINKED";
          groupBookingId = linkedOverlap.bookingId;
        } else {
          status = "AVAILABLE";
        }

        const bookingGroupKey = groupBookingId
          ? crypto
              .createHash("sha256")
              .update(groupBookingId)
              .digest("hex")
              .slice(0, 12)
          : null;

        grid.push({
          startTime: formatMinutesToHHmm(m),
          endTime: formatMinutesToHHmm(m + 30),
          startAt: slotStart.toISOString(),
          endAt: slotEnd.toISOString(),
          status,
          bookingGroupKey,
          pricePerHour: rule?.pricePerHour ?? null,
          slotPrice: rule ? Math.round(rule.pricePerHour / 2) : null,
        });
      }

      return {
        id: pitch.id,
        name: pitch.name,
        pitchType: pitch.pitchType,
        surface: pitch.surface,
        childPitches: pitch.childLinks.map((l) => l.childPitch),
        parentPitches: pitch.parentLinks.map((l) => l.parentPitch),
        slots: grid,
      };
    }),
  };
}
export async function updateComplexApproval(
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
