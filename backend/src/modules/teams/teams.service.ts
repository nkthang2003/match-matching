import {
  createNotificationInTx,
  emitNotification,
} from "../notifications/notifications.emitter";
import { Prisma, TeamRole, UserRole, UserStatus } from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import type {
  AddTeamMemberInput,
  CreateTeamInput,
  ListTeamsQuery,
  UpdateTeamInput,
} from "./teams.schema";

interface Requester {
  id: string;
  role: UserRole;
}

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

export async function createTeam(captainId: string, input: CreateTeamInput) {
  return prisma.$transaction(async (tx) => {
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

    return { member, notification };
  });

  emitNotification(result.notification);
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
