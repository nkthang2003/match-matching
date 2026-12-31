import {
  createNotificationInTx,
  createNotificationsInTx,
  emitNotification,
  emitNotifications,
} from "../notifications/notifications.emitter";
import {
  AttendanceResponse,
  BookingSource,
  BookingStatus,
  MatchMode,
  MatchRequestStatus,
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
  CreateMatchInput,
  CreateMatchRequestInput,
  ListMatchesQuery,
  SubmitAttendanceInput,
} from "./matches.schema";

interface Requester {
  id: string;
  role: UserRole;
}

async function findOverlappingActiveTeamMatch(
  tx: Prisma.TransactionClient,
  params: {
    teamId: string;
    excludeMatchId?: string;
    startAt: Date;
    endAt: Date;
  },
) {
  return tx.match.findFirst({
    where: {
      ...(params.excludeMatchId ? { id: { not: params.excludeMatchId } } : {}),
      status: {
        in: [
          MatchStatus.LOOKING_FOR_OPPONENT,
          MatchStatus.SCHEDULED,
          MatchStatus.IN_PROGRESS,
        ],
      },
      OR: [{ hostTeamId: params.teamId }, { opponentTeamId: params.teamId }],
      booking: {
        startAt: { lt: params.endAt },
        endAt: { gt: params.startAt },
      },
    },
    select: {
      id: true,
      hostTeam: { select: { name: true } },
      opponentTeam: { select: { name: true } },
      booking: { select: { startAt: true, endAt: true } },
    },
  });
}

async function withdrawOverlappingTeamRequests(
  tx: Prisma.TransactionClient,
  params: {
    teamIds: string[];
    excludeMatchId: string;
    startAt: Date;
    endAt: Date;
  },
) {
  if (params.teamIds.length === 0) return [];

  const overlapping = await tx.matchRequest.findMany({
    where: {
      matchId: { not: params.excludeMatchId },
      teamId: { in: params.teamIds },
      status: MatchRequestStatus.PENDING,
      match: {
        status: {
          in: [
            MatchStatus.LOOKING_FOR_OPPONENT,
            MatchStatus.SCHEDULED,
            MatchStatus.IN_PROGRESS,
          ],
        },
        booking: {
          startAt: { lt: params.endAt },
          endAt: { gt: params.startAt },
        },
      },
    },
    select: {
      id: true,
      matchId: true,
      teamId: true,
      team: { select: { name: true, captainId: true } },
      match: {
        select: {
          creatorId: true,
          hostTeam: { select: { name: true } },
        },
      },
    },
  });

  if (overlapping.length === 0) return [];

  await tx.matchRequest.updateMany({
    where: { id: { in: overlapping.map((r) => r.id) } },
    data: { status: MatchRequestStatus.WITHDRAWN },
  });

  const notificationInputs: Prisma.NotificationCreateManyInput[] = [];
  for (const reqItem of overlapping) {
    const hostName = reqItem.match.hostTeam?.name ?? "đội khác";
    notificationInputs.push({
      userId: reqItem.team.captainId,
      type: "MATCH_REQUEST_AUTO_WITHDRAWN",
      title: "Đã tự rút lời mời cáp kèo trùng giờ",
      body: `Lời mời của đội ${reqItem.team.name} gửi tới ${hostName} đã tự động rút vì đội bạn đã chốt một trận khác trùng giờ.`,
      data: { matchId: reqItem.matchId, requestId: reqItem.id },
    });
    if (reqItem.match.creatorId !== reqItem.team.captainId) {
      notificationInputs.push({
        userId: reqItem.match.creatorId,
        type: "MATCH_REQUEST_WITHDRAWN_CONFLICT",
        title: "Đội khách đã tự rút lời mời cáp kèo",
        body: `Đội ${reqItem.team.name} đã chốt một trận khác trùng giờ nên lời mời cáp kèo được tự động rút.`,
        data: { matchId: reqItem.matchId, requestId: reqItem.id },
      });
    }
  }

  return createNotificationsInTx(tx, notificationInputs);
}

const publicUserSelect = {
  id: true,
  fullName: true,
  avatarUrl: true,
  playerProfile: {
    select: {
      preferredPositions: true,
      skillLevel: true,
      preferredFoot: true,
      reliabilityScore: true,
    },
  },
} satisfies Prisma.UserSelect;

const publicTeamSelect = {
  id: true,
  name: true,
  logoUrl: true,
  jerseyColor: true,
  skillLevel: true,
  area: true,
  captainId: true,
  _count: { select: { members: true } },
} satisfies Prisma.TeamSelect;

const publicBookingSelect = {
  id: true,
  bookingCode: true,
  startAt: true,
  endAt: true,
  totalAmount: true,
  depositAmount: true,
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
} satisfies Prisma.BookingSelect;

const matchInclude = {
  creator: { select: publicUserSelect },
  hostTeam: { select: publicTeamSelect },
  opponentTeam: { select: publicTeamSelect },
  booking: { select: publicBookingSelect },
  pickupPost: true,
  chatRoom: { select: { id: true } },
  _count: { select: { requests: true } },
} satisfies Prisma.MatchInclude;

export async function createMatch(creatorId: string, input: CreateMatchInput) {
  return prisma.$transaction(async (tx) => {
    if (input.bookingId) {
      const booking = await tx.booking.findUnique({
        where: { id: input.bookingId },
        select: {
          id: true,
          userId: true,
          source: true,
          status: true,
        },
      });
      if (!booking) {
        throw new AppError(
          404,
          "Không tìm thấy đơn đặt sân",
          "BOOKING_NOT_FOUND",
        );
      }
      if (booking.userId !== creatorId) {
        throw new AppError(
          403,
          "Chỉ chủ đơn đặt sân mới có thể mở kèo trên khung giờ này",
          "FORBIDDEN",
        );
      }
      if (booking.source === BookingSource.OWNER_BLOCK) {
        throw new AppError(
          400,
          "Không thể mở kèo từ slot khóa sân thủ công",
          "INVALID_BOOKING_SOURCE",
        );
      }
      if (
        booking.status !== BookingStatus.CONFIRMED &&
        booking.status !== BookingStatus.CHECKED_IN
      ) {
        throw new AppError(
          400,
          "Chỉ có thể mở kèo từ đơn đặt sân đã xác nhận (CONFIRMED hoặc CHECKED_IN)",
          "BOOKING_NOT_CONFIRMED",
        );
      }

      const existingMatch = await tx.match.findUnique({
        where: { bookingId: input.bookingId },
        select: { id: true },
      });
      if (existingMatch) {
        throw new AppError(
          409,
          "Đơn đặt sân này đã được gắn với một kèo đấu khác",
          "BOOKING_ALREADY_HAS_MATCH",
        );
      }
    }

    let resolvedJerseyColor = input.jerseyColor;
    if (input.hostTeamId) {
      const team = await tx.team.findUnique({
        where: { id: input.hostTeamId },
        select: { id: true, captainId: true, jerseyColor: true },
      });
      if (!team) {
        throw new AppError(404, "Không tìm thấy đội chủ nhà", "TEAM_NOT_FOUND");
      }
      if (team.captainId !== creatorId) {
        throw new AppError(
          403,
          "Chỉ đội trưởng mới có quyền tạo kèo cho đội này",
          "FORBIDDEN",
        );
      }
      if (!resolvedJerseyColor && team.jerseyColor) {
        resolvedJerseyColor = team.jerseyColor;
      }
    }

    const match = await tx.match.create({
      data: {
        bookingId: input.bookingId,
        creatorId,
        hostTeamId: input.hostTeamId,
        mode: input.mode,
        skillLevel: input.skillLevel,
        jerseyColor: resolvedJerseyColor,
        costSplitType: input.costSplitType,
        status:
          input.mode === MatchMode.VERSUS_TEAM
            ? MatchStatus.LOOKING_FOR_OPPONENT
            : MatchStatus.SCHEDULED,
        description: input.description,
      },
    });

    await tx.chatRoom.create({ data: { matchId: match.id } });

    if (input.pickup) {
      await tx.pickupPost.create({
        data: {
          matchId: match.id,
          totalNeeded: input.pickup.totalNeeded,
          feePerPlayer: input.pickup.feePerPlayer,
          neededPositions: Array.from(new Set(input.pickup.neededPositions)),
          autoApprove: input.pickup.autoApprove,
          note: input.pickup.note,
          status: PickupPostStatus.OPEN,
        },
      });
    }

    return tx.match.findUniqueOrThrow({
      where: { id: match.id },
      include: {
        ...matchInclude,
        chatRoom: { select: { id: true } },
      },
    });
  });
}

export async function listMatches(
  query: ListMatchesQuery,
  requesterId?: string,
) {
  const now = new Date();
  const hidePast =
    query.status !== MatchStatus.COMPLETED &&
    query.status !== MatchStatus.CANCELLED;
  const requireFutureStart = query.status === MatchStatus.LOOKING_FOR_OPPONENT;

  const bookingWhere: Prisma.BookingWhereInput = {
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
          startAt: requireFutureStart
            ? {
                gt: now,
                lt: vnDateTimeFromMinutes(query.date, 1440),
              }
            : { lt: vnDateTimeFromMinutes(query.date, 1440) },
          endAt: hidePast
            ? {
                gt:
                  vnDateTimeFromMinutes(query.date, 0) > now
                    ? vnDateTimeFromMinutes(query.date, 0)
                    : now,
              }
            : { gt: vnDateTimeFromMinutes(query.date, 0) },
        }
      : {
          ...(requireFutureStart ? { startAt: { gt: now } } : {}),
          ...(hidePast ? { endAt: { gt: now } } : {}),
        }),
  };

  const where: Prisma.MatchWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.mode ? { mode: query.mode } : {}),
    ...(query.skillLevel ? { skillLevel: query.skillLevel } : {}),
    ...(Object.keys(bookingWhere).length > 0 ? { booking: bookingWhere } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.match.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: matchInclude,
    }),
    prisma.match.count({ where }),
  ]);

  const requestStatusByMatchId = new Map<string, MatchRequestStatus>();
  if (requesterId && items.length > 0) {
    const myTeams = await prisma.team.findMany({
      where: {
        OR: [
          { captainId: requesterId },
          { members: { some: { userId: requesterId } } },
        ],
      },
      select: { id: true },
    });
    const myTeamIds = myTeams.map((t) => t.id);
    if (myTeamIds.length > 0) {
      const myRequests = await prisma.matchRequest.findMany({
        where: {
          matchId: { in: items.map((m) => m.id) },
          teamId: { in: myTeamIds },
        },
        select: { matchId: true, status: true },
      });
      const priority: Record<MatchRequestStatus, number> = {
        ACCEPTED: 4,
        PENDING: 3,
        REJECTED: 2,
        WITHDRAWN: 1,
      };
      for (const reqItem of myRequests) {
        const current = requestStatusByMatchId.get(reqItem.matchId);
        if (!current || priority[reqItem.status] > priority[current]) {
          requestStatusByMatchId.set(reqItem.matchId, reqItem.status);
        }
      }
    }
  }

  return {
    items: items.map((item) => ({
      ...item,
      ...(requesterId
        ? { myTeamRequestStatus: requestStatusByMatchId.get(item.id) ?? null }
        : {}),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function listMyMatches(userId: string) {
  return prisma.match.findMany({
    where: {
      OR: [
        { creatorId: userId },
        { hostTeam: { members: { some: { userId } } } },
        { opponentTeam: { members: { some: { userId } } } },
        {
          pickupPost: {
            applications: {
              some: {
                userId,
                status: {
                  in: [
                    PickupApplicationStatus.PENDING,
                    PickupApplicationStatus.APPROVED,
                    PickupApplicationStatus.WAITLISTED,
                  ],
                },
              },
            },
          },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    include: {
      ...matchInclude,
      chatRoom: { select: { id: true } },
    },
  });
}

export async function getMatchById(matchId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      ...matchInclude,
      chatRoom: { select: { id: true } },
    },
  });

  if (!match) {
    throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
  }

  return match;
}

export async function cancelMatch(matchId: string, requester: Requester) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "matches" WHERE id = ${matchId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }

    const match = await tx.match.findUnique({
      where: { id: matchId },
      include: {
        opponentTeam: { select: { captainId: true, name: true } },
        pickupPost: {
          include: {
            applications: {
              where: {
                status: {
                  in: [
                    PickupApplicationStatus.PENDING,
                    PickupApplicationStatus.APPROVED,
                    PickupApplicationStatus.WAITLISTED,
                  ],
                },
              },
              select: { userId: true },
            },
          },
        },
      },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }
    if (requester.role !== UserRole.ADMIN && match.creatorId !== requester.id) {
      throw new AppError(
        403,
        "Chỉ người tạo kèo mới có quyền hủy kèo",
        "FORBIDDEN",
      );
    }
    if (
      match.status !== MatchStatus.LOOKING_FOR_OPPONENT &&
      match.status !== MatchStatus.SCHEDULED
    ) {
      throw new AppError(
        400,
        `Không thể hủy kèo ở trạng thái ${match.status}`,
        "INVALID_MATCH_STATUS",
      );
    }

    const updated = await tx.match.update({
      where: { id: match.id },
      data: { status: MatchStatus.CANCELLED },
    });

    await tx.matchRequest.updateMany({
      where: { matchId: match.id, status: MatchRequestStatus.PENDING },
      data: { status: MatchRequestStatus.REJECTED },
    });

    const recipientIds = new Set<string>();
    if (match.opponentTeam && match.opponentTeam.captainId !== requester.id) {
      recipientIds.add(match.opponentTeam.captainId);
    }

    if (match.pickupPost) {
      await tx.pickupPost.update({
        where: { id: match.pickupPost.id },
        data: { status: PickupPostStatus.CLOSED },
      });
      for (const app of match.pickupPost.applications) {
        if (app.userId !== requester.id) {
          recipientIds.add(app.userId);
        }
      }
    }

    const notifications = await createNotificationsInTx(
      tx,
      Array.from(recipientIds).map((userId) => ({
          userId,
          type: "MATCH_CANCELLED",
          title: "Kèo đấu đã bị hủy",
          body: "Chủ kèo đã hủy trận đấu bạn tham gia/đăng ký.",
          data: { matchId: match.id },
        })),
    );

    return { updated, notifications };
  });

  emitNotifications(result.notifications);
  return result.updated;
}

export async function createMatchRequest(
  matchId: string,
  requester: Requester,
  input: CreateMatchRequestInput,
) {
  const result = await prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: matchId },
      select: {
        id: true,
        creatorId: true,
        hostTeamId: true,
        mode: true,
        status: true,
        booking: {
          select: {
            startAt: true,
            endAt: true,
          },
        },
      },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }
    if (match.mode === MatchMode.INTERNAL) {
      throw new AppError(
        400,
        "Trận nội bộ không hỗ trợ lời mời cáp đội",
        "MATCH_REQUESTS_NOT_SUPPORTED",
      );
    }
    if (match.status !== MatchStatus.LOOKING_FOR_OPPONENT) {
      throw new AppError(
        400,
        "Kèo đấu hiện không còn mở để nhận đối thủ",
        "MATCH_NOT_OPEN",
      );
    }

    const team = await tx.team.findUnique({
      where: { id: input.teamId },
      select: { id: true, name: true, captainId: true, jerseyColor: true },
    });
    if (!team) {
      throw new AppError(404, "Không tìm thấy đội bóng", "TEAM_NOT_FOUND");
    }
    if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
      throw new AppError(
        403,
        "Chỉ đội trưởng mới có quyền gửi lời mời cáp kèo",
        "FORBIDDEN",
      );
    }
    if (team.id === match.hostTeamId) {
      throw new AppError(
        400,
        "Không thể tự gửi lời mời cáp kèo với đội của mình",
        "SELF_CHALLENGE_NOT_ALLOWED",
      );
    }

    if (match.hostTeamId) {
      const hostMembership = await tx.teamMember.findUnique({
        where: {
          teamId_userId: { teamId: match.hostTeamId, userId: requester.id },
        },
        select: { userId: true },
      });
      if (hostMembership && requester.role !== UserRole.ADMIN) {
        throw new AppError(
          400,
          "Bạn đang là thành viên đội chủ nhà nên không thể cáp kèo đối đầu trận này",
          "ALREADY_IN_HOST_TEAM",
        );
      }
    }

    if (match.booking) {
      const conflictMatch = await findOverlappingActiveTeamMatch(tx, {
        teamId: team.id,
        excludeMatchId: match.id,
        startAt: match.booking.startAt,
        endAt: match.booking.endAt,
      });
      if (conflictMatch) {
        throw new AppError(
          409,
          `Đội ${team.name} đã có lịch đá trận khác trùng giờ nên không thể gửi lời mời cáp kèo`,
          "TEAM_TIME_CONFLICT",
        );
      }
    }

    const existing = await tx.matchRequest.findUnique({
      where: {
        matchId_teamId: { matchId: match.id, teamId: team.id },
      },
    });

    if (existing) {
      if (existing.status === MatchRequestStatus.PENDING) {
        throw new AppError(
          409,
          "Đội của bạn đã gửi lời mời đang chờ duyệt cho kèo này",
          "REQUEST_ALREADY_SENT",
        );
      }
      if (existing.status === MatchRequestStatus.ACCEPTED) {
        throw new AppError(
          409,
          "Lời mời của đội bạn đã được chấp nhận trước đó",
          "REQUEST_ALREADY_ACCEPTED",
        );
      }
      if (existing.status === MatchRequestStatus.REJECTED) {
        throw new AppError(
          409,
          "Lời mời của đội bạn đã bị chủ kèo từ chối",
          "REQUEST_PREVIOUSLY_REJECTED",
        );
      }
    }

    const requestRecord = existing
      ? await tx.matchRequest.update({
          where: { id: existing.id },
          data: {
            message: input.message,
            jerseyColor: input.jerseyColor ?? team.jerseyColor,
            status: MatchRequestStatus.PENDING,
          },
          include: { team: { select: publicTeamSelect } },
        })
      : await tx.matchRequest.create({
          data: {
            matchId: match.id,
            teamId: team.id,
            message: input.message,
            jerseyColor: input.jerseyColor ?? team.jerseyColor,
            status: MatchRequestStatus.PENDING,
          },
          include: { team: { select: publicTeamSelect } },
        });

    const notification = await createNotificationInTx(tx, {
        userId: match.creatorId,
        type: "MATCH_REQUEST_RECEIVED",
        title: "Có đội muốn cáp kèo",
        body: `Đội ${team.name} đã gửi lời mời cáp kèo với đội bạn.`,
        data: { matchId: match.id, requestId: requestRecord.id },
    });

    return { requestRecord, notification };
  });

  emitNotification(result.notification);
  return result.requestRecord;
}

export async function listMatchRequests(matchId: string, requester: Requester) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, creatorId: true, hostTeamId: true, mode: true },
  });
  if (!match) {
    throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
  }
  if (match.mode === MatchMode.INTERNAL) {
    throw new AppError(
      400,
      "Trận nội bộ không hỗ trợ lời mời cáp đội",
      "MATCH_REQUESTS_NOT_SUPPORTED",
    );
  }

  const isHostOrAdmin =
    match.creatorId === requester.id || requester.role === UserRole.ADMIN;

  const requests = await prisma.matchRequest.findMany({
    where: {
      matchId,
      ...(isHostOrAdmin ? {} : { team: { captainId: requester.id } }),
    },
    orderBy: { createdAt: "asc" },
    include: {
      team: {
        select: {
          ...publicTeamSelect,
          captain: {
            select: {
              id: true,
              fullName: true,
              phone: true,
            },
          },
        },
      },
    },
  });

  const overlapByTeamId = new Map<
    string,
    Array<{ id: string; fullName: string }>
  >();
  if (isHostOrAdmin && match.hostTeamId && requests.length > 0) {
    const hostMembers = await prisma.teamMember.findMany({
      where: { teamId: match.hostTeamId },
      select: { userId: true },
    });
    const hostUserIds = hostMembers.map((m) => m.userId);
    if (hostUserIds.length > 0) {
      const overlappingMembers = await prisma.teamMember.findMany({
        where: {
          teamId: { in: requests.map((r) => r.teamId) },
          userId: { in: hostUserIds },
        },
        select: {
          teamId: true,
          user: { select: { id: true, fullName: true } },
        },
      });
      for (const m of overlappingMembers) {
        const list = overlapByTeamId.get(m.teamId) ?? [];
        list.push(m.user);
        overlapByTeamId.set(m.teamId, list);
      }
    }
  }

  // Chỉ lộ số điện thoại đội trưởng đội khách khi kèo đã chốt hoặc là chính đội đó
  return requests.map((req) => {
    const overlapMembers = overlapByTeamId.get(req.teamId) ?? [];
    return {
      ...req,
      overlapMemberCount: overlapMembers.length,
      overlapMembers,
      team: {
        ...req.team,
        captain: {
          id: req.team.captain.id,
          fullName: req.team.captain.fullName,
          ...(req.status === MatchRequestStatus.ACCEPTED ||
          req.team.captainId === requester.id
            ? { phone: req.team.captain.phone }
            : {}),
        },
      },
    };
  });
}

export async function acceptMatchRequest(
  matchId: string,
  requestId: string,
  requester: Requester,
) {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "matches" WHERE id = ${matchId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }

    const match = await tx.match.findUnique({
      where: { id: matchId },
      include: {
        hostTeam: { select: { name: true } },
        booking: { select: { startAt: true, endAt: true } },
      },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }
    if (match.mode === MatchMode.INTERNAL) {
      throw new AppError(
        400,
        "Trận nội bộ không hỗ trợ lời mời cáp đội",
        "MATCH_REQUESTS_NOT_SUPPORTED",
      );
    }
    if (requester.role !== UserRole.ADMIN && match.creatorId !== requester.id) {
      throw new AppError(
        403,
        "Chỉ chủ kèo mới có quyền chốt đối thủ",
        "FORBIDDEN",
      );
    }
    if (match.status !== MatchStatus.LOOKING_FOR_OPPONENT || match.opponentTeamId) {
      throw new AppError(
        409,
        "Kèo đấu này đã chốt đối thủ hoặc không còn mở",
        "MATCH_ALREADY_MATCHED",
      );
    }

    const request = await tx.matchRequest.findUnique({
      where: { id: requestId },
      include: {
        team: { select: { id: true, name: true, captainId: true } },
      },
    });
    if (!request || request.matchId !== match.id) {
      throw new AppError(
        404,
        "Không tìm thấy lời mời cáp kèo",
        "REQUEST_NOT_FOUND",
      );
    }
    if (request.status !== MatchRequestStatus.PENDING) {
      throw new AppError(
        400,
        "Lời mời không còn ở trạng thái chờ duyệt (PENDING)",
        "INVALID_REQUEST_STATUS",
      );
    }

    if (match.booking) {
      const conflictMatch = await findOverlappingActiveTeamMatch(tx, {
        teamId: request.teamId,
        excludeMatchId: match.id,
        startAt: match.booking.startAt,
        endAt: match.booking.endAt,
      });
      if (conflictMatch) {
        throw new AppError(
          409,
          `Đội ${request.team.name} đã được chốt một trận khác trùng giờ nên không thể chấp nhận lời mời này`,
          "TEAM_TIME_CONFLICT",
        );
      }
    }

    const otherPending = await tx.matchRequest.findMany({
      where: {
        matchId: match.id,
        id: { not: request.id },
        status: MatchRequestStatus.PENDING,
      },
      include: {
        team: { select: { captainId: true, name: true } },
      },
    });

    await tx.matchRequest.update({
      where: { id: request.id },
      data: { status: MatchRequestStatus.ACCEPTED },
    });

    if (otherPending.length > 0) {
      await tx.matchRequest.updateMany({
        where: { id: { in: otherPending.map((r) => r.id) } },
        data: { status: MatchRequestStatus.REJECTED },
      });
    }

    await tx.match.update({
      where: { id: match.id },
      data: {
        opponentTeamId: request.teamId,
        status: MatchStatus.SCHEDULED,
      },
    });

    // Tự hủy đơn vãng lai đang hoạt động của các thành viên thuộc đội đối thủ vừa được chốt
    const opponentMembers = await tx.teamMember.findMany({
      where: { teamId: request.teamId },
      select: { userId: true },
    });
    const opponentMemberIds = opponentMembers.map((m) => m.userId);

    const pickupPost = await tx.pickupPost.findUnique({
      where: { matchId: match.id },
      select: {
        id: true,
        totalNeeded: true,
        approvedCount: true,
        status: true,
      },
    });

    let cancelledPickupApps: Array<{
      id: string;
      userId: string;
      status: PickupApplicationStatus;
    }> = [];

    if (pickupPost && opponentMemberIds.length > 0) {
      cancelledPickupApps = await tx.pickupApplication.findMany({
        where: {
          pickupPostId: pickupPost.id,
          userId: { in: opponentMemberIds },
          status: {
            in: [
              PickupApplicationStatus.PENDING,
              PickupApplicationStatus.WAITLISTED,
              PickupApplicationStatus.APPROVED,
            ],
          },
        },
        select: { id: true, userId: true, status: true },
      });

      if (cancelledPickupApps.length > 0) {
        await tx.pickupApplication.updateMany({
          where: { id: { in: cancelledPickupApps.map((a) => a.id) } },
          data: { status: PickupApplicationStatus.CANCELLED },
        });

        const approvedRemovedCount = cancelledPickupApps.filter(
          (a) => a.status === PickupApplicationStatus.APPROVED,
        ).length;

        if (approvedRemovedCount > 0) {
          const nextApprovedCount = Math.max(
            0,
            pickupPost.approvedCount - approvedRemovedCount,
          );
          const nextStatus =
            pickupPost.status === PickupPostStatus.FULL &&
            nextApprovedCount < pickupPost.totalNeeded
              ? PickupPostStatus.OPEN
              : pickupPost.status;

          await tx.pickupPost.update({
            where: { id: pickupPost.id },
            data: {
              approvedCount: nextApprovedCount,
              status: nextStatus,
            },
          });
        }
      }
    }

    const chatRoom = await tx.chatRoom.findUniqueOrThrow({
      where: { matchId: match.id },
    });

    const hostName = match.hostTeam?.name ?? "đội chủ nhà";
    const notifications: Prisma.NotificationCreateManyInput[] = [
      {
        userId: request.team.captainId,
        type: "MATCH_REQUEST_ACCEPTED",
        title: "Chốt kèo thành công",
        body: `Đội ${hostName} đã đồng ý cáp kèo với ${request.team.name}.`,
        data: { matchId: match.id, chatRoomId: chatRoom.id },
      },
      ...otherPending.map((r) => ({
        userId: r.team.captainId,
        type: "MATCH_REQUEST_REJECTED",
        title: "Kèo đấu đã chọn đối thủ khác",
        body: `Lời mời của đội ${r.team.name} không được chọn vì chủ kèo đã chốt đội khác.`,
        data: { matchId: match.id, requestId: r.id },
      })),
      ...cancelledPickupApps.map((a) => ({
        userId: a.userId,
        type: "PICKUP_AUTO_CANCELLED",
        title: "Đơn đá vãng lai đã được tự hủy",
        body: `Đội ${request.team.name} của bạn đã được chốt làm đối thủ của trận này nên đơn đăng ký vãng lai đã tự động hủy.`,
        data: { matchId: match.id, pickupPostId: pickupPost!.id },
      })),
    ];

    const createdNotifications = await createNotificationsInTx(
      tx,
      notifications,
    );

    const conflictRequestNotifications = match.booking
      ? await withdrawOverlappingTeamRequests(tx, {
          teamIds: [request.teamId, match.hostTeamId].filter(
            (id): id is string => Boolean(id),
          ),
          excludeMatchId: match.id,
          startAt: match.booking.startAt,
          endAt: match.booking.endAt,
        })
      : [];

    const updatedMatch = await tx.match.findUniqueOrThrow({
      where: { id: match.id },
      include: {
        ...matchInclude,
        chatRoom: { select: { id: true } },
      },
    });

    return {
      match: updatedMatch,
      acceptedRequestId: request.id,
      rejectedCount: otherPending.length,
      chatRoom,
      notifications: [
        ...createdNotifications,
        ...conflictRequestNotifications,
      ],
    };
  });

  emitNotifications(result.notifications);
  const { notifications: _notifications, ...response } = result;
  return response;
}

export async function rejectMatchRequest(
  matchId: string,
  requestId: string,
  requester: Requester,
) {
  const result = await prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: matchId },
      select: { id: true, creatorId: true, mode: true },
    });
    if (!match) {
      throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
    }
    if (match.mode === MatchMode.INTERNAL) {
      throw new AppError(
        400,
        "Trận nội bộ không hỗ trợ lời mời cáp đội",
        "MATCH_REQUESTS_NOT_SUPPORTED",
      );
    }
    if (requester.role !== UserRole.ADMIN && match.creatorId !== requester.id) {
      throw new AppError(
        403,
        "Chỉ chủ kèo mới có quyền từ chối lời mời",
        "FORBIDDEN",
      );
    }

    const request = await tx.matchRequest.findUnique({
      where: { id: requestId },
      include: { team: { select: { captainId: true, name: true } } },
    });
    if (!request || request.matchId !== matchId) {
      throw new AppError(
        404,
        "Không tìm thấy lời mời cáp kèo",
        "REQUEST_NOT_FOUND",
      );
    }
    if (request.status !== MatchRequestStatus.PENDING) {
      throw new AppError(
        400,
        "Lời mời không còn ở trạng thái chờ duyệt (PENDING)",
        "INVALID_REQUEST_STATUS",
      );
    }

    const updated = await tx.matchRequest.update({
      where: { id: request.id },
      data: { status: MatchRequestStatus.REJECTED },
    });

    const notification = await createNotificationInTx(tx, {
        userId: request.team.captainId,
        type: "MATCH_REQUEST_REJECTED",
        title: "Lời mời cáp kèo bị từ chối",
        body: `Chủ kèo đã từ chối lời mời từ đội ${request.team.name}.`,
        data: { matchId, requestId: request.id },
    });

    return { updated, notification };
  });

  emitNotification(result.notification);
  return result.updated;
}

export async function withdrawMatchRequest(
  matchId: string,
  requestId: string,
  requester: Requester,
) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { mode: true },
  });
  if (!match) {
    throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
  }
  if (match.mode === MatchMode.INTERNAL) {
    throw new AppError(
      400,
      "Trận nội bộ không hỗ trợ lời mời cáp đội",
      "MATCH_REQUESTS_NOT_SUPPORTED",
    );
  }

  const request = await prisma.matchRequest.findUnique({
    where: { id: requestId },
    include: {
      team: { select: { captainId: true } },
      match: { select: { mode: true } },
    },
  });
  if (!request || request.matchId !== matchId) {
    throw new AppError(
      404,
      "Không tìm thấy lời mời cáp kèo",
      "REQUEST_NOT_FOUND",
    );
  }
  if (request.match.mode === MatchMode.INTERNAL) {
    throw new AppError(
      400,
      "Trận nội bộ không hỗ trợ lời mời cáp đội",
      "MATCH_REQUESTS_NOT_SUPPORTED",
    );
  }
  if (
    requester.role !== UserRole.ADMIN &&
    request.team.captainId !== requester.id
  ) {
    throw new AppError(
      403,
      "Chỉ đội trưởng đội gửi lời mời mới có thể rút lại",
      "FORBIDDEN",
    );
  }
  if (request.status !== MatchRequestStatus.PENDING) {
    throw new AppError(
      400,
      "Chỉ có thể rút lời mời đang ở trạng thái chờ duyệt (PENDING)",
      "INVALID_REQUEST_STATUS",
    );
  }

  return prisma.matchRequest.update({
    where: { id: request.id },
    data: { status: MatchRequestStatus.WITHDRAWN },
  });
}

export async function submitMatchAttendance(
  matchId: string,
  userId: string,
  input: SubmitAttendanceInput,
) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      mode: true,
      hostTeamId: true,
      opponentTeamId: true,
      status: true,
    },
  });
  if (!match) {
    throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
  }
  if (
    match.status === MatchStatus.CANCELLED ||
    match.status === MatchStatus.COMPLETED
  ) {
    throw new AppError(
      400,
      "Không thể điểm danh cho trận đấu đã kết thúc hoặc bị hủy",
      "INVALID_MATCH_STATUS",
    );
  }

  const isParticipatingTeam =
    input.teamId === match.hostTeamId ||
    (match.mode === MatchMode.VERSUS_TEAM &&
      input.teamId === match.opponentTeamId);
  if (!isParticipatingTeam) {
    throw new AppError(
      400,
      "Đội bóng này không tham gia kèo đấu",
      "TEAM_NOT_IN_MATCH",
    );
  }

  const membership = await prisma.teamMember.findUnique({
    where: {
      teamId_userId: { teamId: input.teamId, userId },
    },
  });
  if (!membership) {
    throw new AppError(
      403,
      "Bạn không phải thành viên của đội bóng này",
      "FORBIDDEN",
    );
  }

  return prisma.$transaction(async (tx) => {
    if (
      match.mode === MatchMode.VERSUS_TEAM &&
      input.response === AttendanceResponse.GOING
    ) {
      await tx.matchAttendance.deleteMany({
        where: {
          matchId: match.id,
          userId,
          teamId: { not: input.teamId },
        },
      });
    }

    return tx.matchAttendance.upsert({
      where: {
        matchId_teamId_userId: {
          matchId: match.id,
          teamId: input.teamId,
          userId,
        },
      },
      update: { response: input.response },
      create: {
        matchId: match.id,
        teamId: input.teamId,
        userId,
        response: input.response,
      },
      include: {
        user: { select: publicUserSelect },
      },
    });
  });
}

export async function getMatchAttendance(
  matchId: string,
  requester: Requester,
) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      mode: true,
      creatorId: true,
      hostTeamId: true,
      opponentTeamId: true,
    },
  });
  if (!match) {
    throw new AppError(404, "Không tìm thấy kèo đấu", "NOT_FOUND");
  }

  const participatingTeamIds = [
    match.hostTeamId,
    ...(match.mode === MatchMode.VERSUS_TEAM ? [match.opponentTeamId] : []),
  ].filter((id): id is string => Boolean(id));

  const isCreatorOrAdmin =
    match.creatorId === requester.id || requester.role === UserRole.ADMIN;

  if (!isCreatorOrAdmin) {
    const memberCheck =
      participatingTeamIds.length > 0
        ? await prisma.teamMember.findFirst({
            where: {
              teamId: { in: participatingTeamIds },
              userId: requester.id,
            },
            select: { userId: true },
          })
        : null;
    if (!memberCheck) {
      throw new AppError(
        403,
        "Chỉ thành viên hai đội tham gia mới xem được danh sách điểm danh",
        "FORBIDDEN",
      );
    }
  }

  const [teams, records] = await Promise.all([
    participatingTeamIds.length > 0
      ? prisma.team.findMany({
          where: { id: { in: participatingTeamIds } },
          include: {
            members: {
              include: { user: { select: publicUserSelect } },
              orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
            },
          },
        })
      : [],
    prisma.matchAttendance.findMany({
      where: { matchId },
    }),
  ]);

  const responseMap = new Map(
    records.map((r) => [`${r.teamId}:${r.userId}`, r]),
  );

  return {
    matchId,
    teams: teams.map((team) => {
      let going = 0;
      let absent = 0;
      let maybe = 0;
      let noResponse = 0;

      const roster = team.members.map((m) => {
        const rec = responseMap.get(`${team.id}:${m.userId}`);
        if (rec?.response === AttendanceResponse.GOING) going++;
        else if (rec?.response === AttendanceResponse.ABSENT) absent++;
        else if (rec?.response === AttendanceResponse.MAYBE) maybe++;
        else noResponse++;

        return {
          user: m.user,
          teamRole: m.role,
          response: rec?.response ?? null,
          updatedAt: rec?.updatedAt ?? null,
        };
      });

      return {
        teamId: team.id,
        teamName: team.name,
        side:
          match.mode === MatchMode.INTERNAL
            ? "INTERNAL"
            : team.id === match.hostTeamId
              ? "HOST"
              : "OPPONENT",
        summary: {
          total: team.members.length,
          going,
          absent,
          maybe,
          noResponse,
        },
        roster,
      };
    }),
  };
}
