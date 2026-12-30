import {
  createNotificationInTx,
  emitNotification,
} from "../notifications/notifications.emitter";
import {
  BookingSource,
  BookingStatus,
  PickupApplicationStatus,
  Prisma,
  ReviewTargetType,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import type {
  CreateReviewInput,
  ListMyReviewsQuery,
  PaginationQuery,
} from "./reviews.schema";

const reviewerSelect = {
  id: true,
  fullName: true,
  playerProfile: {
    select: {
      skillLevel: true,
      preferredPositions: true,
      reliabilityScore: true,
    },
  },
} satisfies Prisma.UserSelect;

async function getRatingSummary(where: Prisma.ReviewWhereInput) {
  const [agg, groups] = await Promise.all([
    prisma.review.aggregate({
      where,
      _avg: { rating: true },
      _count: { rating: true },
    }),
    prisma.review.groupBy({
      by: ["rating"],
      where,
      _count: { rating: true },
    }),
  ]);

  const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const g of groups) {
    breakdown[g.rating] = g._count.rating;
  }

  return {
    averageRating:
      agg._avg.rating !== null ? Math.round(agg._avg.rating * 10) / 10 : 0,
    totalReviews: agg._count.rating,
    breakdown,
  };
}

export async function createReview(
  reviewerId: string,
  input: CreateReviewInput,
) {
  const booking = await prisma.booking.findUnique({
    where: { id: input.bookingId },
    include: {
      pitch: {
        include: {
          complex: {
            select: { id: true, name: true, ownerId: true },
          },
        },
      },
      match: {
        select: {
          creatorId: true,
          hostTeam: {
            select: { members: { select: { userId: true } } },
          },
          opponentTeam: {
            select: { members: { select: { userId: true } } },
          },
          pickupPost: {
            select: {
              applications: {
                where: { status: PickupApplicationStatus.APPROVED },
                select: { userId: true },
              },
            },
          },
        },
      },
    },
  });

  if (!booking) {
    throw new AppError(404, "Không tìm thấy đơn đặt sân", "BOOKING_NOT_FOUND");
  }
  if (booking.source === BookingSource.OWNER_BLOCK) {
    throw new AppError(
      400,
      "Không thể đánh giá khung giờ khóa sân thủ công",
      "INVALID_BOOKING_SOURCE",
    );
  }
  if (
    booking.status !== BookingStatus.CHECKED_IN &&
    booking.status !== BookingStatus.COMPLETED
  ) {
    throw new AppError(
      400,
      "Chỉ có thể đánh giá sau khi đơn đặt sân đã check-in hoặc hoàn tất",
      "BOOKING_NOT_COMPLETED",
    );
  }

  const participantIds = new Set<string>([booking.userId]);
  if (booking.match) {
    participantIds.add(booking.match.creatorId);
    for (const m of booking.match.hostTeam?.members ?? []) {
      participantIds.add(m.userId);
    }
    for (const m of booking.match.opponentTeam?.members ?? []) {
      participantIds.add(m.userId);
    }
    for (const app of booking.match.pickupPost?.applications ?? []) {
      participantIds.add(app.userId);
    }
  }

  if (!participantIds.has(reviewerId)) {
    throw new AppError(
      403,
      "Chỉ người tham gia đơn đặt sân hoặc kèo đấu này mới có quyền đánh giá",
      "FORBIDDEN",
    );
  }

  if (input.targetType === ReviewTargetType.COMPLEX) {
    if (input.targetId !== booking.pitch.complex.id) {
      throw new AppError(
        400,
        "Cụm sân đánh giá không khớp với đơn đặt sân này",
        "INVALID_REVIEW_TARGET",
      );
    }
  } else {
    if (input.targetId === reviewerId) {
      throw new AppError(
        400,
        "Bạn không thể tự đánh giá chính mình",
        "CANNOT_REVIEW_SELF",
      );
    }
    if (!participantIds.has(input.targetId)) {
      throw new AppError(
        400,
        "Người chơi này không tham gia đơn đặt sân hoặc kèo đấu",
        "TARGET_NOT_IN_BOOKING",
      );
    }
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.review.create({
        data: {
          bookingId: booking.id,
          reviewerId,
          targetType: input.targetType,
          targetId: input.targetId,
          rating: input.rating,
          comment: input.comment,
        },
        include: {
          reviewer: { select: reviewerSelect },
        },
      });

      let notification: Awaited<ReturnType<typeof createNotificationInTx>> | null =
        null;
      const notifyUserId =
        input.targetType === ReviewTargetType.COMPLEX
          ? booking.pitch.complex.ownerId
          : input.targetId;

      if (notifyUserId !== reviewerId) {
        notification = await createNotificationInTx(tx, {
            userId: notifyUserId,
            type:
              input.targetType === ReviewTargetType.COMPLEX
                ? "COMPLEX_REVIEWED"
                : "PLAYER_REVIEWED",
            title:
              input.targetType === ReviewTargetType.COMPLEX
                ? "Cụm sân nhận đánh giá mới"
                : "Bạn nhận đánh giá mới",
            body: `${created.reviewer.fullName} đã chấm ${input.rating}/5 sao.`,
            data: {
              reviewId: created.id,
              bookingId: booking.id,
              targetType: input.targetType,
              targetId: input.targetId,
            },
        });
      }

      return { review: created, notification };
    });

    if (result.notification) emitNotification(result.notification);

    const summary = await getRatingSummary({
      targetType: input.targetType,
      targetId: input.targetId,
    });

    return { review: result.review, summary };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(
        409,
        "Bạn đã đánh giá đối tượng này cho đơn đặt sân trên rồi",
        "REVIEW_ALREADY_EXISTS",
      );
    }
    throw err;
  }
}

export async function listComplexReviews(
  complexId: string,
  query: PaginationQuery,
) {
  const complex = await prisma.pitchComplex.findUnique({
    where: { id: complexId },
    select: { id: true, name: true, district: true },
  });
  if (!complex) {
    throw new AppError(404, "Không tìm thấy cụm sân", "NOT_FOUND");
  }

  const where: Prisma.ReviewWhereInput = {
    targetType: ReviewTargetType.COMPLEX,
    targetId: complexId,
  };
  const skip = (query.page - 1) * query.limit;

  const [items, total, summary] = await Promise.all([
    prisma.review.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: { reviewer: { select: reviewerSelect } },
    }),
    prisma.review.count({ where }),
    getRatingSummary(where),
  ]);

  return {
    complex,
    summary,
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listPlayerReviews(
  userId: string,
  query: PaginationQuery,
) {
  const player = await prisma.user.findUnique({
    where: { id: userId },
    select: reviewerSelect,
  });
  if (!player) {
    throw new AppError(404, "Không tìm thấy người chơi", "NOT_FOUND");
  }

  const where: Prisma.ReviewWhereInput = {
    targetType: ReviewTargetType.PLAYER,
    targetId: userId,
  };
  const skip = (query.page - 1) * query.limit;

  const [items, total, summary] = await Promise.all([
    prisma.review.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: { reviewer: { select: reviewerSelect } },
    }),
    prisma.review.count({ where }),
    getRatingSummary(where),
  ]);

  return {
    player,
    summary,
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listMyReviews(userId: string, query: ListMyReviewsQuery) {
  const where: Prisma.ReviewWhereInput =
    query.scope === "received"
      ? { targetType: ReviewTargetType.PLAYER, targetId: userId }
      : { reviewerId: userId };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.review.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        reviewer: { select: reviewerSelect },
        booking: {
          select: {
            id: true,
            bookingCode: true,
            startAt: true,
            pitch: {
              select: {
                name: true,
                complex: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    }),
    prisma.review.count({ where }),
  ]);

  return {
    scope: query.scope,
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listMyReliabilityLogs(
  userId: string,
  query: PaginationQuery,
) {
  const skip = (query.page - 1) * query.limit;
  const [profile, items, total] = await Promise.all([
    prisma.playerProfile.findUnique({
      where: { userId },
      select: { reliabilityScore: true },
    }),
    prisma.reliabilityLog.findMany({
      where: { userId },
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
    }),
    prisma.reliabilityLog.count({ where: { userId } }),
  ]);

  return {
    reliabilityScore: profile?.reliabilityScore ?? 100,
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
