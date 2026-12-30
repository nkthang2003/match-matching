import {
  createNotificationInTx,
  createNotificationsInTx,
  emitNotification,
  emitNotifications,
} from "../notifications/notifications.emitter";
import {
  MatchStatus,
  PickupApplicationStatus,
  PickupPostStatus,
  Prisma,
  UserRole,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import { vnDateTimeFromMinutes } from "../../utils/vn-time";
import type {
  ApplyPickupInput,
  CreatePickupPostInput,
  ListPickupPostsQuery,
  ReviewPickupApplicationInput,
  UpdatePickupPostInput,
} from "./pickup.schema";

interface Requester {
  id: string;
  role: UserRole;
}

const NO_SHOW_PENALTY = 15;

const publicUserSelect = {
  id: true,
  fullName: true,
  playerProfile: {
    select: {
      preferredPositions: true,
      skillLevel: true,
      preferredFoot: true,
      reliabilityScore: true,
    },
  },
} satisfies Prisma.UserSelect;

const pickupMatchSelect = {
  id: true,
  creatorId: true,
  bookingId: true,
  hostTeamId: true,
  opponentTeamId: true,
  mode: true,
  skillLevel: true,
  jerseyColor: true,
  costSplitType: true,
  status: true,
  description: true,
  creator: { select: publicUserSelect },
  hostTeam: { select: { id: true, name: true, jerseyColor: true, area: true } },
  opponentTeam: {
    select: { id: true, name: true, jerseyColor: true, area: true },
  },
  booking: {
    select: {
      id: true,
      bookingCode: true,
      startAt: true,
      endAt: true,
      status: true,
      pitch: {
        select: {
          id: true,
          name: true,
          pitchType: true,
          surface: true,
          complex: {
            select: {
              id: true,
              name: true,
              address: true,
              district: true,
              lat: true,
              lng: true,
            },
          },
        },
      },
    },
  },
  chatRoom: { select: { id: true } },
} satisfies Prisma.MatchSelect;

export async function createPickupPost(
  requester: Requester,
  input: CreatePickupPostInput,
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "matches" WHERE id = ${input.matchId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "MATCH_NOT_FOUND");
    }

    const match = await tx.match.findUnique({
      where: { id: input.matchId },
      select: {
        id: true,
        creatorId: true,
        mode: true,
        status: true,
      },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "MATCH_NOT_FOUND");
    }
    if (requester.role !== UserRole.ADMIN && match.creatorId !== requester.id) {
      throw new AppError(
        403,
        "Chỉ chủ kèo mới có quyền mở bài tuyển vãng lai",
        "FORBIDDEN",
      );
    }
    if (
      match.status === MatchStatus.CANCELLED ||
      match.status === MatchStatus.COMPLETED
    ) {
      throw new AppError(
        400,
        "Không thể mở bài tuyển vãng lai cho kèo đã hủy hoặc đã kết thúc",
        "INVALID_MATCH_STATUS",
      );
    }

    const existing = await tx.pickupPost.findUnique({
      where: { matchId: match.id },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        409,
        "Kèo đấu này đã có bài tuyển vãng lai",
        "PICKUP_POST_EXISTS",
      );
    }

    const post = await tx.pickupPost.create({
      data: {
        matchId: match.id,
        totalNeeded: input.totalNeeded,
        feePerPlayer: input.feePerPlayer,
        neededPositions: Array.from(new Set(input.neededPositions)),
        autoApprove: input.autoApprove,
        note: input.note,
        status: PickupPostStatus.OPEN,
      },
    });

    return tx.pickupPost.findUniqueOrThrow({
      where: { id: post.id },
      include: { match: { select: pickupMatchSelect } },
    });
  });
}

export async function listPickupPosts(query: ListPickupPostsQuery) {
  const matchWhere: Prisma.MatchWhereInput = {
    status: {
      in: [
        MatchStatus.LOOKING_FOR_OPPONENT,
        MatchStatus.SCHEDULED,
        MatchStatus.IN_PROGRESS,
      ],
    },
    ...(query.skillLevel ? { skillLevel: query.skillLevel } : {}),
    ...(query.district || query.date
      ? {
          booking: {
            ...(query.district
              ? {
                  pitch: {
                    complex: {
                      district: {
                        contains: query.district,
                        mode: "insensitive",
                      },
                    },
                  },
                }
              : {}),
            ...(query.date
              ? {
                  startAt: { lt: vnDateTimeFromMinutes(query.date, 1440) },
                  endAt: { gt: vnDateTimeFromMinutes(query.date, 0) },
                }
              : {}),
          },
        }
      : {}),
  };

  const where: Prisma.PickupPostWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.position ? { neededPositions: { has: query.position } } : {}),
    match: matchWhere,
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.pickupPost.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        match: { select: pickupMatchSelect },
        _count: { select: { applications: true } },
      },
    }),
    prisma.pickupPost.count({ where }),
  ]);

  return {
    items: items.map((item) => ({
      ...item,
      remainingSlots: Math.max(0, item.totalNeeded - item.approvedCount),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPickupPostById(postId: string) {
  const post = await prisma.pickupPost.findUnique({
    where: { id: postId },
    include: {
      match: { select: pickupMatchSelect },
      _count: { select: { applications: true } },
    },
  });
  if (!post) {
    throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
  }

  return {
    ...post,
    remainingSlots: Math.max(0, post.totalNeeded - post.approvedCount),
  };
}

export async function listMyPickupApplications(userId: string) {
  return prisma.pickupApplication.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      pickupPost: {
        include: {
          match: { select: pickupMatchSelect },
        },
      },
    },
  });
}

export async function updatePickupPost(
  postId: string,
  requester: Requester,
  input: UpdatePickupPostInput,
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "pickup_posts" WHERE id = ${postId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }

    const post = await tx.pickupPost.findUnique({
      where: { id: postId },
      include: { match: { select: { creatorId: true, status: true } } },
    });
    if (!post) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }
    if (
      requester.role !== UserRole.ADMIN &&
      post.match.creatorId !== requester.id
    ) {
      throw new AppError(
        403,
        "Chỉ chủ kèo mới có quyền cập nhật bài tuyển",
        "FORBIDDEN",
      );
    }

    const nextTotalNeeded = input.totalNeeded ?? post.totalNeeded;
    if (nextTotalNeeded < post.approvedCount) {
      throw new AppError(
        400,
        `Số lượng cần tuyển (${nextTotalNeeded}) không thể nhỏ hơn số người đã duyệt (${post.approvedCount})`,
        "TOTAL_NEEDED_BELOW_APPROVED",
      );
    }

    let nextStatus = post.status;
    if (input.status === PickupPostStatus.CLOSED) {
      nextStatus = PickupPostStatus.CLOSED;
    } else if (input.status === PickupPostStatus.OPEN) {
      if (
        post.match.status === MatchStatus.CANCELLED ||
        post.match.status === MatchStatus.COMPLETED
      ) {
        throw new AppError(
          400,
          "Không thể mở lại tuyển vãng lai cho kèo đã hủy hoặc đã kết thúc",
          "INVALID_MATCH_STATUS",
        );
      }
      nextStatus =
        post.approvedCount >= nextTotalNeeded
          ? PickupPostStatus.FULL
          : PickupPostStatus.OPEN;
    } else if (post.status !== PickupPostStatus.CLOSED) {
      nextStatus =
        post.approvedCount >= nextTotalNeeded
          ? PickupPostStatus.FULL
          : PickupPostStatus.OPEN;
    }

    const updated = await tx.pickupPost.update({
      where: { id: post.id },
      data: {
        totalNeeded: nextTotalNeeded,
        ...(input.feePerPlayer !== undefined
          ? { feePerPlayer: input.feePerPlayer }
          : {}),
        ...(input.neededPositions !== undefined
          ? { neededPositions: Array.from(new Set(input.neededPositions)) }
          : {}),
        ...(input.autoApprove !== undefined
          ? { autoApprove: input.autoApprove }
          : {}),
        ...(input.note !== undefined ? { note: input.note } : {}),
        status: nextStatus,
      },
      include: { match: { select: pickupMatchSelect } },
    });

    return {
      ...updated,
      remainingSlots: Math.max(0, updated.totalNeeded - updated.approvedCount),
    };
  });
}

export async function applyToPickupPost(
  postId: string,
  userId: string,
  input: ApplyPickupInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    // Khóa dòng pickup_posts để chống nhiều người vượt totalNeeded khi autoApprove = true
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "pickup_posts" WHERE id = ${postId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }

    const post = await tx.pickupPost.findUnique({
      where: { id: postId },
      include: {
        match: {
          select: {
            id: true,
            creatorId: true,
            hostTeamId: true,
            opponentTeamId: true,
            status: true,
          },
        },
      },
    });
    if (!post) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }
    if (
      post.status === PickupPostStatus.CLOSED ||
      post.match.status === MatchStatus.CANCELLED ||
      post.match.status === MatchStatus.COMPLETED
    ) {
      throw new AppError(
        400,
        "Bài tuyển vãng lai đã đóng hoặc trận đấu đã kết thúc",
        "PICKUP_POST_CLOSED",
      );
    }
    if (post.match.creatorId === userId) {
      throw new AppError(
        400,
        "Chủ kèo không thể tự đăng ký vãng lai vào bài của mình",
        "HOST_CANNOT_APPLY",
      );
    }

    const participatingTeamIds = [
      post.match.hostTeamId,
      post.match.opponentTeamId,
    ].filter((teamId): teamId is string => teamId !== null);
    const participatingMembership =
      participatingTeamIds.length > 0
        ? await tx.teamMember.findFirst({
            where: {
              userId,
              teamId: { in: participatingTeamIds },
            },
            select: { teamId: true },
          })
        : null;
    if (participatingMembership) {
      throw new AppError(
        400,
        "Bạn đã là thành viên của đội tham gia kèo nên không cần đăng ký vãng lai",
        "TEAM_MEMBER_CANNOT_APPLY",
      );
    }

    const existing = await tx.pickupApplication.findUnique({
      where: {
        pickupPostId_userId: { pickupPostId: post.id, userId },
      },
    });

    if (existing) {
      if (
        existing.status === PickupApplicationStatus.PENDING ||
        existing.status === PickupApplicationStatus.APPROVED ||
        existing.status === PickupApplicationStatus.WAITLISTED
      ) {
        throw new AppError(
          409,
          "Bạn đã đăng ký bài tuyển này trước đó",
          "ALREADY_APPLIED",
        );
      }
      if (
        existing.status === PickupApplicationStatus.REJECTED ||
        existing.status === PickupApplicationStatus.NO_SHOW
      ) {
        throw new AppError(
          409,
          "Không thể đăng ký lại sau khi đã bị từ chối hoặc ghi nhận vắng mặt",
          "APPLICATION_CLOSED",
        );
      }
    }

    let nextAppStatus: PickupApplicationStatus;
    let nextApprovedCount = post.approvedCount;
    let nextPostStatus = post.status;
    let confirmedAt: Date | null = null;

    if (
      post.autoApprove &&
      post.status === PickupPostStatus.OPEN &&
      post.approvedCount < post.totalNeeded
    ) {
      nextAppStatus = PickupApplicationStatus.APPROVED;
      confirmedAt = new Date();
      nextApprovedCount = post.approvedCount + 1;
      if (nextApprovedCount >= post.totalNeeded) {
        nextPostStatus = PickupPostStatus.FULL;
      }
    } else if (
      post.status === PickupPostStatus.FULL ||
      post.approvedCount >= post.totalNeeded
    ) {
      nextAppStatus = PickupApplicationStatus.WAITLISTED;
    } else {
      nextAppStatus = PickupApplicationStatus.PENDING;
    }

    const normalizedPositions = Array.from(
      new Set(
        input.positions && input.positions.length > 0
          ? input.positions
          : input.position
            ? [input.position]
            : [],
      ),
    );

    const application = existing
      ? await tx.pickupApplication.update({
          where: { id: existing.id },
          data: {
            position: normalizedPositions[0] ?? null,
            positions: normalizedPositions,
            note: input.note ?? null,
            status: nextAppStatus,
            confirmedAt,
          },
          include: { user: { select: publicUserSelect } },
        })
      : await tx.pickupApplication.create({
          data: {
            pickupPostId: post.id,
            userId,
            position: normalizedPositions[0] ?? null,
            positions: normalizedPositions,
            note: input.note,
            status: nextAppStatus,
            confirmedAt,
          },
          include: { user: { select: publicUserSelect } },
        });

    if (
      nextApprovedCount !== post.approvedCount ||
      nextPostStatus !== post.status
    ) {
      await tx.pickupPost.update({
        where: { id: post.id },
        data: {
          approvedCount: nextApprovedCount,
          status: nextPostStatus,
        },
      });
    }

    const notifications: Prisma.NotificationCreateManyInput[] = [
      {
        userId: post.match.creatorId,
        type:
          nextAppStatus === PickupApplicationStatus.APPROVED
            ? "PICKUP_AUTO_APPROVED"
            : "PICKUP_APPLICATION_RECEIVED",
        title:
          nextAppStatus === PickupApplicationStatus.APPROVED
            ? "Có cầu thủ vãng lai vừa vào kèo"
            : "Có đơn đăng ký vãng lai mới",
        body: `${application.user.fullName} đã đăng ký (${nextAppStatus}).`,
        data: {
          pickupPostId: post.id,
          applicationId: application.id,
          matchId: post.match.id,
        },
      },
    ];

    if (nextAppStatus === PickupApplicationStatus.APPROVED) {
      notifications.push({
        userId,
        type: "PICKUP_APPROVED",
        title: "Đăng ký vãng lai thành công",
        body: "Bạn đã được duyệt tự động vào kèo đấu.",
        data: { pickupPostId: post.id, matchId: post.match.id },
      });
    }

    const createdNotifications = await createNotificationsInTx(
      tx,
      notifications,
    );

    return {
      application,
      pickupPost: {
        id: post.id,
        totalNeeded: post.totalNeeded,
        approvedCount: nextApprovedCount,
        remainingSlots: Math.max(0, post.totalNeeded - nextApprovedCount),
        status: nextPostStatus,
      },
      notifications: createdNotifications,
    };
  });

  emitNotifications(result.notifications);
  const { notifications: _notifications, ...response } = result;
  return response;
}

export async function listPickupApplications(
  postId: string,
  requester: Requester,
) {
  const post = await prisma.pickupPost.findUnique({
    where: { id: postId },
    include: { match: { select: { creatorId: true } } },
  });
  if (!post) {
    throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
  }

  const isHostOrAdmin =
    post.match.creatorId === requester.id || requester.role === UserRole.ADMIN;

  const applications = await prisma.pickupApplication.findMany({
    where: {
      pickupPostId: postId,
      ...(isHostOrAdmin ? {} : { userId: requester.id }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      user: {
        select: {
          ...publicUserSelect,
          phone: true,
        },
      },
    },
  });

  return applications.map((app) => ({
    ...app,
    user: {
      id: app.user.id,
      fullName: app.user.fullName,
      playerProfile: app.user.playerProfile,
      ...(app.status === PickupApplicationStatus.APPROVED ||
      app.userId === requester.id
        ? { phone: app.user.phone }
        : {}),
    },
  }));
}

export async function reviewPickupApplication(
  postId: string,
  applicationId: string,
  requester: Requester,
  input: ReviewPickupApplicationInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "pickup_posts" WHERE id = ${postId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }

    const post = await tx.pickupPost.findUnique({
      where: { id: postId },
      include: {
        match: { select: { id: true, creatorId: true, bookingId: true } },
      },
    });
    if (!post) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }
    if (
      requester.role !== UserRole.ADMIN &&
      post.match.creatorId !== requester.id
    ) {
      throw new AppError(
        403,
        "Chỉ chủ kèo mới có quyền duyệt đơn vãng lai",
        "FORBIDDEN",
      );
    }

    const app = await tx.pickupApplication.findUnique({
      where: { id: applicationId },
    });
    if (!app || app.pickupPostId !== post.id) {
      throw new AppError(
        404,
        "Không tìm thấy đơn đăng ký vãng lai",
        "APPLICATION_NOT_FOUND",
      );
    }

    let nextApprovedCount = post.approvedCount;
    let nextPostStatus = post.status;
    let updatedApp;
    let notification: Awaited<ReturnType<typeof createNotificationInTx>>;

    if (input.action === "APPROVE") {
      if (
        app.status !== PickupApplicationStatus.PENDING &&
        app.status !== PickupApplicationStatus.WAITLISTED
      ) {
        throw new AppError(
          400,
          `Không thể duyệt đơn ở trạng thái ${app.status}`,
          "INVALID_APPLICATION_STATUS",
        );
      }
      if (post.status === PickupPostStatus.CLOSED) {
        throw new AppError(400, "Bài tuyển đã đóng", "PICKUP_POST_CLOSED");
      }
      if (post.approvedCount >= post.totalNeeded) {
        throw new AppError(
          409,
          "Bài tuyển đã đủ số lượng người chơi",
          "PICKUP_POST_FULL",
        );
      }

      nextApprovedCount = post.approvedCount + 1;
      if (nextApprovedCount >= post.totalNeeded) {
        nextPostStatus = PickupPostStatus.FULL;
      }

      updatedApp = await tx.pickupApplication.update({
        where: { id: app.id },
        data: {
          status: PickupApplicationStatus.APPROVED,
          confirmedAt: new Date(),
        },
        include: { user: { select: publicUserSelect } },
      });

      notification = await createNotificationInTx(tx, {
          userId: app.userId,
          type: "PICKUP_APPROVED",
          title: "Bạn đã được duyệt đá vãng lai",
          body: "Chủ kèo đã duyệt đơn đăng ký của bạn.",
          data: { pickupPostId: post.id, matchId: post.match.id },
      });
    } else if (input.action === "REJECT") {
      if (
        app.status !== PickupApplicationStatus.PENDING &&
        app.status !== PickupApplicationStatus.WAITLISTED &&
        app.status !== PickupApplicationStatus.APPROVED
      ) {
        throw new AppError(
          400,
          `Không thể từ chối đơn ở trạng thái ${app.status}`,
          "INVALID_APPLICATION_STATUS",
        );
      }
      if (post.status === PickupPostStatus.CLOSED) {
        throw new AppError(400, "Bài tuyển đã đóng", "PICKUP_POST_CLOSED");
      }

      if (app.status === PickupApplicationStatus.APPROVED) {
        nextApprovedCount = Math.max(0, post.approvedCount - 1);
        if (
          post.status === PickupPostStatus.FULL &&
          nextApprovedCount < post.totalNeeded
        ) {
          nextPostStatus = PickupPostStatus.OPEN;
        }
      }

      updatedApp = await tx.pickupApplication.update({
        where: { id: app.id },
        data: { status: PickupApplicationStatus.REJECTED },
        include: { user: { select: publicUserSelect } },
      });

      notification = await createNotificationInTx(tx, {
          userId: app.userId,
          type: "PICKUP_REJECTED",
          title: "Đơn đăng ký vãng lai bị từ chối",
          body: "Chủ kèo đã từ chối hoặc gỡ slot đăng ký của bạn.",
          data: { pickupPostId: post.id, matchId: post.match.id },
      });
    } else {
      // NO_SHOW
      if (app.status !== PickupApplicationStatus.APPROVED) {
        throw new AppError(
          400,
          "Chỉ có thể đánh dấu vắng mặt (NO_SHOW) cho đơn đã duyệt (APPROVED)",
          "INVALID_APPLICATION_STATUS",
        );
      }

      updatedApp = await tx.pickupApplication.update({
        where: { id: app.id },
        data: { status: PickupApplicationStatus.NO_SHOW },
        include: { user: { select: publicUserSelect } },
      });

      const profile = await tx.playerProfile.findUnique({
        where: { userId: app.userId },
        select: { reliabilityScore: true },
      });
      const currentScore = profile?.reliabilityScore ?? 100;
      const nextScore = Math.max(0, currentScore - NO_SHOW_PENALTY);

      await tx.playerProfile.upsert({
        where: { userId: app.userId },
        update: { reliabilityScore: nextScore },
        create: { userId: app.userId, reliabilityScore: nextScore },
      });

      await tx.reliabilityLog.create({
        data: {
          userId: app.userId,
          bookingId: post.match.bookingId,
          matchId: post.match.id,
          delta: nextScore - currentScore,
          reason: "PICKUP_NO_SHOW",
        },
      });

      notification = await createNotificationInTx(tx, {
          userId: app.userId,
          type: "PICKUP_NO_SHOW",
          title: "Ghi nhận vắng mặt trận vãng lai",
          body: `Điểm uy tín của bạn bị trừ ${currentScore - nextScore} điểm (còn ${nextScore}).`,
          data: {
            pickupPostId: post.id,
            matchId: post.match.id,
            reliabilityScore: nextScore,
          },
      });
    }

    if (
      nextApprovedCount !== post.approvedCount ||
      nextPostStatus !== post.status
    ) {
      await tx.pickupPost.update({
        where: { id: post.id },
        data: {
          approvedCount: nextApprovedCount,
          status: nextPostStatus,
        },
      });
    }

    return {
      application: updatedApp,
      pickupPost: {
        id: post.id,
        totalNeeded: post.totalNeeded,
        approvedCount: nextApprovedCount,
        remainingSlots: Math.max(0, post.totalNeeded - nextApprovedCount),
        status: nextPostStatus,
      },
      notification,
    };
  });

  emitNotification(result.notification);
  const { notification: _notification, ...response } = result;
  return response;
}

export async function cancelMyPickupApplication(
  postId: string,
  applicationId: string,
  userId: string,
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "pickup_posts" WHERE id = ${postId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }

    const post = await tx.pickupPost.findUnique({
      where: { id: postId },
      include: { match: { select: { id: true, creatorId: true } } },
    });
    if (!post) {
      throw new AppError(404, "Không tìm thấy bài tuyển vãng lai", "NOT_FOUND");
    }

    const app = await tx.pickupApplication.findUnique({
      where: { id: applicationId },
    });
    if (!app || app.pickupPostId !== post.id) {
      throw new AppError(
        404,
        "Không tìm thấy đơn đăng ký vãng lai",
        "APPLICATION_NOT_FOUND",
      );
    }
    if (app.userId !== userId) {
      throw new AppError(
        403,
        "Bạn không có quyền hủy đơn đăng ký của người khác",
        "FORBIDDEN",
      );
    }
    if (
      app.status !== PickupApplicationStatus.PENDING &&
      app.status !== PickupApplicationStatus.WAITLISTED &&
      app.status !== PickupApplicationStatus.APPROVED
    ) {
      throw new AppError(
        400,
        `Không thể hủy đơn ở trạng thái ${app.status}`,
        "INVALID_APPLICATION_STATUS",
      );
    }

    const wasApproved = app.status === PickupApplicationStatus.APPROVED;
    const updatedApp = await tx.pickupApplication.update({
      where: { id: app.id },
      data: { status: PickupApplicationStatus.CANCELLED },
    });

    let nextApprovedCount = post.approvedCount;
    let nextPostStatus = post.status;
    let promotedApplicationId: string | null = null;
    let notification: Awaited<ReturnType<typeof createNotificationInTx>> | null =
      null;

    if (wasApproved) {
      const decremented = Math.max(0, post.approvedCount - 1);

      if (
        post.autoApprove &&
        post.status !== PickupPostStatus.CLOSED &&
        decremented < post.totalNeeded
      ) {
        const nextWaitlisted = await tx.pickupApplication.findFirst({
          where: {
            pickupPostId: post.id,
            status: PickupApplicationStatus.WAITLISTED,
          },
          orderBy: { createdAt: "asc" },
        });

        if (nextWaitlisted) {
          await tx.pickupApplication.update({
            where: { id: nextWaitlisted.id },
            data: {
              status: PickupApplicationStatus.APPROVED,
              confirmedAt: new Date(),
            },
          });
          promotedApplicationId = nextWaitlisted.id;
          nextApprovedCount = decremented + 1;
          nextPostStatus =
            nextApprovedCount >= post.totalNeeded
              ? PickupPostStatus.FULL
              : PickupPostStatus.OPEN;

          notification = await createNotificationInTx(tx, {
              userId: nextWaitlisted.userId,
              type: "PICKUP_PROMOTED_FROM_WAITLIST",
              title: "Bạn đã được đôn vào slot chính",
              body: "Có người vừa rút slot nên bạn đã được chuyển từ hàng chờ lên APPROVED.",
              data: {
                pickupPostId: post.id,
                applicationId: nextWaitlisted.id,
                matchId: post.match.id,
              },
          });
        } else {
          nextApprovedCount = decremented;
          if (post.status === PickupPostStatus.FULL) {
            nextPostStatus = PickupPostStatus.OPEN;
          }
        }
      } else {
        nextApprovedCount = decremented;
        if (
          post.status === PickupPostStatus.FULL &&
          nextApprovedCount < post.totalNeeded
        ) {
          nextPostStatus = PickupPostStatus.OPEN;
        }
      }

      if (
        nextApprovedCount !== post.approvedCount ||
        nextPostStatus !== post.status
      ) {
        await tx.pickupPost.update({
          where: { id: post.id },
          data: {
            approvedCount: nextApprovedCount,
            status: nextPostStatus,
          },
        });
      }
    }

    return {
      application: updatedApp,
      promotedApplicationId,
      pickupPost: {
        id: post.id,
        totalNeeded: post.totalNeeded,
        approvedCount: nextApprovedCount,
        remainingSlots: Math.max(0, post.totalNeeded - nextApprovedCount),
        status: nextPostStatus,
      },
      notification,
    };
  });

  if (result.notification) emitNotification(result.notification);
  const { notification: _notification, ...response } = result;
  return response;
}
