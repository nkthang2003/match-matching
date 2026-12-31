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
  TeamInvitationStatus,
  TeamRole,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import type {
  AddTeamMemberInput,
  CreateTeamInput,
  ListTeamsQuery,
  UpdateTeamInput,
} from "./teams.schema";

export const MAX_TEAMS_PER_USER = 5;

async function cancelTeamMatchPickupApps(
  tx: Prisma.TransactionClient,
  params: {
    teamId: string;
    teamName: string;
    userId: string;
    playerName: string;
  },
) {
  const apps = await tx.pickupApplication.findMany({
    where: {
      userId: params.userId,
      status: {
        in: [
          PickupApplicationStatus.PENDING,
          PickupApplicationStatus.WAITLISTED,
          PickupApplicationStatus.APPROVED,
        ],
      },
      pickupPost: {
        match: {
          status: {
            in: [
              MatchStatus.LOOKING_FOR_OPPONENT,
              MatchStatus.SCHEDULED,
              MatchStatus.IN_PROGRESS,
            ],
          },
          OR: [
            { hostTeamId: params.teamId },
            { opponentTeamId: params.teamId },
          ],
        },
      },
    },
    select: {
      id: true,
      status: true,
      pickupPostId: true,
      pickupPost: {
        select: {
          id: true,
          matchId: true,
          match: { select: { creatorId: true } },
        },
      },
    },
  });

  if (apps.length === 0) return [];

  const notificationInputs: Prisma.NotificationCreateManyInput[] = [];
  for (const app of apps) {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "pickup_posts" WHERE id = ${app.pickupPostId}::uuid FOR UPDATE
    `;
    const post = await tx.pickupPost.findUnique({
      where: { id: app.pickupPostId },
      select: { id: true, approvedCount: true, totalNeeded: true, status: true },
    });

    await tx.pickupApplication.update({
      where: { id: app.id },
      data: { status: PickupApplicationStatus.CANCELLED },
    });

    const wasApproved = app.status === PickupApplicationStatus.APPROVED;
    if (wasApproved && post) {
      const nextApprovedCount = Math.max(0, post.approvedCount - 1);
      const nextStatus =
        post.status === PickupPostStatus.FULL &&
        nextApprovedCount < post.totalNeeded
          ? PickupPostStatus.OPEN
          : post.status;
      if (
        nextApprovedCount !== post.approvedCount ||
        nextStatus !== post.status
      ) {
        await tx.pickupPost.update({
          where: { id: post.id },
          data: { approvedCount: nextApprovedCount, status: nextStatus },
        });
      }
    }

    notificationInputs.push({
      userId: params.userId,
      type: "PICKUP_AUTO_CANCELLED_JOINED_TEAM",
      title: "Đã tự hủy đơn vãng lai",
      body: `Bạn đã gia nhập đội ${params.teamName} nên đơn đăng ký đá vãng lai ở trận của đội đã được tự động hủy.`,
      data: {
        pickupPostId: app.pickupPostId,
        applicationId: app.id,
        matchId: app.pickupPost.matchId,
      },
    });

    if (app.pickupPost.match.creatorId !== params.userId) {
      notificationInputs.push({
        userId: app.pickupPost.match.creatorId,
        type: "PICKUP_SLOT_FREED_JOINED_TEAM",
        title: wasApproved
          ? "Đã giải phóng 1 slot vãng lai"
          : "Ứng viên vãng lai đã gia nhập đội",
        body: wasApproved
          ? `${params.playerName} đã gia nhập đội ${params.teamName} nên hệ thống tự động hủy đơn vãng lai và trả lại 1 slot trống.`
          : `${params.playerName} đã gia nhập đội ${params.teamName} nên đơn vãng lai đang chờ đã tự động hủy.`,
        data: {
          pickupPostId: app.pickupPostId,
          applicationId: app.id,
          matchId: app.pickupPost.matchId,
        },
      });
    }
  }

  return createNotificationsInTx(tx, notificationInputs);
}

async function assertUnderTeamLimit(
  tx: Prisma.TransactionClient | typeof prisma,
  userId: string,
  subject: "SELF" | "TARGET",
) {
  const count = await tx.teamMember.count({ where: { userId } });
  if (count >= MAX_TEAMS_PER_USER) {
    throw new AppError(
      409,
      subject === "SELF"
        ? `Bạn đã tham gia tối đa ${MAX_TEAMS_PER_USER} đội bóng. Hãy rời một đội trước khi tham gia hoặc tạo đội mới.`
        : `Cầu thủ này đã tham gia tối đa ${MAX_TEAMS_PER_USER} đội bóng nên không thể mời thêm.`,
      "MAX_TEAMS_LIMIT_REACHED",
    );
  }
}

interface Requester {
  id: string;
  role: UserRole;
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

export async function createTeam(captainId: string, input: CreateTeamInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${captainId}::text, 1))`;
    await assertUnderTeamLimit(tx, captainId, "SELF");

    const team = await tx.team.create({
      data: {
        name: input.name,
        logoUrl: input.logoUrl,
        jerseyColor: input.jerseyColor,
        skillLevel: input.skillLevel,
        area: input.area,
        captainId,
      },
    });

    await tx.teamMember.create({
      data: {
        teamId: team.id,
        userId: captainId,
        role: TeamRole.CAPTAIN,
      },
    });

    return tx.team.findUniqueOrThrow({
      where: { id: team.id },
      include: {
        captain: { select: publicUserSelect },
        members: {
          include: { user: { select: publicUserSelect } },
          orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
        },
        _count: { select: { members: true } },
      },
    });
  });
}

export async function listTeams(query: ListTeamsQuery) {
  const where: Prisma.TeamWhereInput = {
    ...(query.skillLevel ? { skillLevel: query.skillLevel } : {}),
    ...(query.area
      ? { area: { contains: query.area, mode: "insensitive" } }
      : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { area: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    prisma.team.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: {
        captain: { select: publicUserSelect },
        _count: { select: { members: true } },
      },
    }),
    prisma.team.count({ where }),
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

export async function listMyTeams(userId: string) {
  const teams = await prisma.team.findMany({
    where: {
      members: { some: { userId } },
    },
    orderBy: { createdAt: "desc" },
    include: {
      captain: { select: publicUserSelect },
      members: {
        where: { userId },
        select: { role: true, joinedAt: true },
      },
      _count: { select: { members: true } },
    },
  });

  return teams.map(({ members, ...team }) => ({
    ...team,
    myRole: members[0]?.role ?? null,
    joinedAt: members[0]?.joinedAt ?? null,
  }));
}

export async function getTeamById(teamId: string) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      captain: { select: publicUserSelect },
      members: {
        include: { user: { select: publicUserSelect } },
        orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
      },
      _count: { select: { members: true } },
    },
  });

  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }

  return team;
}

export async function updateTeam(
  teamId: string,
  requester: Requester,
  input: UpdateTeamInput,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
    throw new AppError(
      403,
      "Chỉ đội trưởng mới có quyền cập nhật thông tin đội",
      "FORBIDDEN",
    );
  }

  return prisma.team.update({
    where: { id: teamId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      ...(input.jerseyColor !== undefined
        ? { jerseyColor: input.jerseyColor }
        : {}),
      ...(input.skillLevel !== undefined
        ? { skillLevel: input.skillLevel }
        : {}),
      ...(input.area !== undefined ? { area: input.area } : {}),
    },
    include: {
      captain: { select: publicUserSelect },
      _count: { select: { members: true } },
    },
  });
}

export async function addTeamMember(
  teamId: string,
  requester: Requester,
  input: AddTeamMemberInput,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, name: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
    throw new AppError(
      403,
      "Chỉ đội trưởng mới có quyền thêm thành viên",
      "FORBIDDEN",
    );
  }

  const targetUser = await prisma.user.findFirst({
    where: input.userId
      ? { id: input.userId }
      : { email: { equals: input.email!, mode: "insensitive" } },
    select: { id: true, fullName: true, status: true },
  });

  if (!targetUser) {
    throw new AppError(404, "Không tìm thấy người dùng", "USER_NOT_FOUND");
  }
  if (targetUser.status !== UserStatus.ACTIVE) {
    throw new AppError(
      400,
      "Tài khoản người dùng hiện không hoạt động",
      "USER_NOT_ACTIVE",
    );
  }

  const existing = await prisma.teamMember.findUnique({
    where: {
      teamId_userId: { teamId: team.id, userId: targetUser.id },
    },
  });
  if (existing) {
    throw new AppError(
      409,
      "Người dùng đã là thành viên của đội",
      "ALREADY_TEAM_MEMBER",
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${targetUser.id}::text, 1))`;
    await assertUnderTeamLimit(tx, targetUser.id, "TARGET");

    const member = await tx.teamMember.create({
      data: {
        teamId: team.id,
        userId: targetUser.id,
        role: TeamRole.MEMBER,
      },
      include: {
        user: { select: publicUserSelect },
      },
    });

    const notification = await createNotificationInTx(tx, {
        userId: targetUser.id,
        type: "TEAM_MEMBER_ADDED",
        title: "Bạn đã được thêm vào đội bóng",
        body: `Đội trưởng đã thêm bạn vào đội ${team.name}.`,
        data: { teamId: team.id },
    });

    const pickupNotifications = await cancelTeamMatchPickupApps(tx, {
      teamId: team.id,
      teamName: team.name,
      userId: targetUser.id,
      playerName: member.user.fullName,
    });

    return { member, notifications: [notification, ...pickupNotifications] };
  });

  emitNotifications(result.notifications);
  return result.member;
}

export async function removeTeamMember(
  teamId: string,
  targetUserId: string,
  requester: Requester,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }

  const isSelf = requester.id === targetUserId;
  const isCaptainOrAdmin =
    team.captainId === requester.id || requester.role === UserRole.ADMIN;

  if (!isSelf && !isCaptainOrAdmin) {
    throw new AppError(
      403,
      "Bạn không có quyền xóa thành viên này",
      "FORBIDDEN",
    );
  }

  if (targetUserId === team.captainId) {
    throw new AppError(
      400,
      "Không thể xóa hoặc rời đội khi đang là đội trưởng",
      "CANNOT_REMOVE_CAPTAIN",
    );
  }

  const existing = await prisma.teamMember.findUnique({
    where: {
      teamId_userId: { teamId: team.id, userId: targetUserId },
    },
  });
  if (!existing) {
    throw new AppError(
      404,
      "Người dùng không thuộc đội bóng này",
      "MEMBER_NOT_FOUND",
    );
  }

  await prisma.teamMember.delete({
    where: {
      teamId_userId: { teamId: team.id, userId: targetUserId },
    },
  });

  return { removed: true, teamId: team.id, userId: targetUserId };
}

export async function inviteTeamMember(
  teamId: string,
  requester: Requester,
  input: AddTeamMemberInput,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, name: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
    throw new AppError(
      403,
      "Chỉ đội trưởng mới có quyền gửi lời mời vào đội",
      "FORBIDDEN",
    );
  }

  const targetUser = await prisma.user.findFirst({
    where: input.userId
      ? { id: input.userId }
      : { email: { equals: input.email!, mode: "insensitive" } },
    select: { id: true, fullName: true, email: true, role: true, status: true },
  });
  if (!targetUser) {
    throw new AppError(
      404,
      "Không tìm thấy cầu thủ với email này trong hệ thống.",
      "USER_NOT_FOUND",
    );
  }
  if (targetUser.role !== UserRole.USER) {
    throw new AppError(
      400,
      "Email này không phải tài khoản cầu thủ nên không thể mời vào đội.",
      "NOT_PLAYER_ACCOUNT",
    );
  }
  if (targetUser.status !== UserStatus.ACTIVE) {
    throw new AppError(
      400,
      "Tài khoản người dùng hiện không hoạt động",
      "USER_NOT_ACTIVE",
    );
  }

  const existingMember = await prisma.teamMember.findUnique({
    where: { teamId_userId: { teamId: team.id, userId: targetUser.id } },
  });
  if (existingMember) {
    throw new AppError(
      409,
      "Người dùng đã là thành viên của đội",
      "ALREADY_TEAM_MEMBER",
    );
  }

  await assertUnderTeamLimit(prisma, targetUser.id, "TARGET");

  const existingInvite = await prisma.teamInvitation.findUnique({
    where: {
      teamId_invitedUserId: { teamId: team.id, invitedUserId: targetUser.id },
    },
  });
  if (existingInvite?.status === TeamInvitationStatus.PENDING) {
    throw new AppError(
      409,
      "Đã có lời mời đang chờ người này phản hồi",
      "INVITATION_ALREADY_PENDING",
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const invitation = await tx.teamInvitation.upsert({
      where: {
        teamId_invitedUserId: {
          teamId: team.id,
          invitedUserId: targetUser.id,
        },
      },
      update: {
        invitedById: requester.id,
        status: TeamInvitationStatus.PENDING,
        respondedAt: null,
      },
      create: {
        teamId: team.id,
        invitedUserId: targetUser.id,
        invitedById: requester.id,
        status: TeamInvitationStatus.PENDING,
      },
      include: {
        invitedUser: {
          select: { ...publicUserSelect, email: true },
        },
        team: {
          select: {
            id: true,
            name: true,
            logoUrl: true,
            skillLevel: true,
            area: true,
            jerseyColor: true,
            _count: { select: { members: true } },
          },
        },
      },
    });

    const notification = await createNotificationInTx(tx, {
      userId: targetUser.id,
      type: "TEAM_INVITATION",
      title: "Lời mời tham gia đội bóng",
      body: `Đội trưởng mời bạn gia nhập đội ${team.name}. Chạm để đồng ý hoặc từ chối.`,
      data: { teamId: team.id, invitationId: invitation.id },
    });

    return { invitation, notification };
  });

  emitNotification(result.notification);
  return result.invitation;
}

export async function listMyTeamInvitations(userId: string) {
  return prisma.teamInvitation.findMany({
    where: {
      invitedUserId: userId,
      status: TeamInvitationStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
    include: {
      team: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
          jerseyColor: true,
          skillLevel: true,
          area: true,
          captainId: true,
          _count: { select: { members: true } },
        },
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  });
}

export async function listTeamInvitations(
  teamId: string,
  requester: Requester,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
    throw new AppError(
      403,
      "Chỉ đội trưởng mới có quyền xem danh sách lời mời của đội",
      "FORBIDDEN",
    );
  }

  return prisma.teamInvitation.findMany({
    where: {
      teamId,
      status: TeamInvitationStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
    include: {
      invitedUser: {
        select: { ...publicUserSelect, email: true },
      },
    },
  });
}

export async function respondTeamInvitation(
  invitationId: string,
  requester: Requester,
  action: "ACCEPT" | "REJECT",
) {
  const result = await prisma.$transaction(async (tx) => {
    const invitation = await tx.teamInvitation.findUnique({
      where: { id: invitationId },
      include: {
        team: { select: { id: true, name: true, captainId: true } },
        invitedUser: { select: { id: true, fullName: true } },
      },
    });
    if (!invitation) {
      throw new AppError(404, "Không tìm thấy lời mời", "NOT_FOUND");
    }
    if (invitation.invitedUserId !== requester.id) {
      throw new AppError(
        403,
        "Bạn không có quyền phản hồi lời mời này",
        "FORBIDDEN",
      );
    }
    if (invitation.status !== TeamInvitationStatus.PENDING) {
      throw new AppError(
        400,
        "Lời mời này đã được xử lý hoặc đã bị hủy",
        "INVALID_INVITATION_STATUS",
      );
    }

    if (action === "REJECT") {
      const updated = await tx.teamInvitation.update({
        where: { id: invitation.id },
        data: {
          status: TeamInvitationStatus.REJECTED,
          respondedAt: new Date(),
        },
      });

      const notification = await createNotificationInTx(tx, {
        userId: invitation.team.captainId,
        type: "TEAM_INVITATION_REJECTED",
        title: "Lời mời vào đội bị từ chối",
        body: `${invitation.invitedUser.fullName} đã từ chối gia nhập đội ${invitation.team.name}.`,
        data: { teamId: invitation.team.id, invitationId: invitation.id },
      });

      return { invitation: updated, notification };
    }

    // ACCEPT: khóa theo userId để chống vượt quá 5 đội khi bấm đồng ý đồng thời
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${requester.id}::text, 1))`;
    await assertUnderTeamLimit(tx, requester.id, "SELF");

    const alreadyMember = await tx.teamMember.findUnique({
      where: {
        teamId_userId: {
          teamId: invitation.team.id,
          userId: requester.id,
        },
      },
    });
    if (!alreadyMember) {
      await tx.teamMember.create({
        data: {
          teamId: invitation.team.id,
          userId: requester.id,
          role: TeamRole.MEMBER,
        },
      });
    }

    const updated = await tx.teamInvitation.update({
      where: { id: invitation.id },
      data: {
        status: TeamInvitationStatus.ACCEPTED,
        respondedAt: new Date(),
      },
    });

    const notification = await createNotificationInTx(tx, {
      userId: invitation.team.captainId,
      type: "TEAM_INVITATION_ACCEPTED",
      title: "Thành viên mới gia nhập đội",
      body: `${invitation.invitedUser.fullName} đã đồng ý gia nhập đội ${invitation.team.name}.`,
      data: { teamId: invitation.team.id, invitationId: invitation.id },
    });

    const pickupNotifications = await cancelTeamMatchPickupApps(tx, {
      teamId: invitation.team.id,
      teamName: invitation.team.name,
      userId: requester.id,
      playerName: invitation.invitedUser.fullName,
    });

    return {
      invitation: updated,
      notification,
      pickupNotifications,
    };
  });

  emitNotifications([
    result.notification,
    ...(result.pickupNotifications ?? []),
  ]);
  return result.invitation;
}

export async function cancelTeamInvitation(
  teamId: string,
  invitationId: string,
  requester: Requester,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, captainId: true },
  });
  if (!team) {
    throw new AppError(404, "Không tìm thấy đội bóng", "NOT_FOUND");
  }
  if (requester.role !== UserRole.ADMIN && team.captainId !== requester.id) {
    throw new AppError(
      403,
      "Chỉ đội trưởng mới có quyền hủy lời mời",
      "FORBIDDEN",
    );
  }

  const invitation = await prisma.teamInvitation.findUnique({
    where: { id: invitationId },
  });
  if (!invitation || invitation.teamId !== teamId) {
    throw new AppError(404, "Không tìm thấy lời mời", "NOT_FOUND");
  }
  if (invitation.status !== TeamInvitationStatus.PENDING) {
    throw new AppError(
      400,
      "Chỉ có thể hủy lời mời đang chờ phản hồi",
      "INVALID_INVITATION_STATUS",
    );
  }

  return prisma.teamInvitation.update({
    where: { id: invitationId },
    data: { status: TeamInvitationStatus.CANCELLED, respondedAt: new Date() },
  });
}
