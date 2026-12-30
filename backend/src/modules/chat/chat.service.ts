import {
  ChatRoomType,
  PickupApplicationStatus,
  UserRole,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { getIo } from "../../config/socket";
import { AppError } from "../../utils/app-error";
import type { ListMessagesQuery, SendMessageInput } from "./chat.schema";

export interface ChatRequester {
  id: string;
  role: UserRole;
}

const senderSelect = {
  id: true,
  fullName: true,
};

export async function assertChatRoomAccess(
  roomId: string,
  requester: ChatRequester,
) {
  const room = await prisma.chatRoom.findUnique({
    where: { id: roomId },
    include: {
      match: {
        select: {
          id: true,
          creatorId: true,
          hostTeamId: true,
          opponentTeamId: true,
          pickupPost: { select: { id: true } },
        },
      },
    },
  });

  if (!room) {
    throw new AppError(404, "Không tìm thấy phòng chat", "CHAT_ROOM_NOT_FOUND");
  }

  if (
    requester.role === UserRole.ADMIN ||
    room.match.creatorId === requester.id
  ) {
    return room;
  }

  const teamIds =
    room.type === ChatRoomType.FRIENDLY
      ? [room.match.hostTeamId, room.match.opponentTeamId].filter(
          (id): id is string => Boolean(id),
        )
      : [room.match.hostTeamId].filter((id): id is string => Boolean(id));

  if (teamIds.length > 0) {
    const member = await prisma.teamMember.findFirst({
      where: {
        teamId: { in: teamIds },
        userId: requester.id,
      },
      select: { userId: true },
    });
    if (member) return room;
  }

  if (room.type === ChatRoomType.PICKUP && room.match.pickupPost) {
    const approvedApp = await prisma.pickupApplication.findUnique({
      where: {
        pickupPostId_userId: {
          pickupPostId: room.match.pickupPost.id,
          userId: requester.id,
        },
      },
      select: { status: true },
    });
    if (approvedApp?.status === PickupApplicationStatus.APPROVED) {
      return room;
    }
  }

  throw new AppError(
    403,
    "Bạn không có quyền truy cập phòng chat này",
    "FORBIDDEN",
  );
}

export async function listMyChatRooms(requester: ChatRequester) {
  const rooms = await prisma.chatRoom.findMany({
    where: {
      OR: [
        { match: { creatorId: requester.id } },
        {
          match: { hostTeam: { members: { some: { userId: requester.id } } } },
        },
        {
          type: ChatRoomType.FRIENDLY,
          match: {
            opponentTeam: { members: { some: { userId: requester.id } } },
          },
        },
        {
          type: ChatRoomType.PICKUP,
          match: {
            pickupPost: {
              applications: {
                some: {
                  userId: requester.id,
                  status: PickupApplicationStatus.APPROVED,
                },
              },
            },
          },
        },
      ],
    },
    include: {
      match: {
        select: {
          id: true,
          matchType: true,
          status: true,
          hostTeam: { select: { id: true, name: true, logoUrl: true } },
          opponentTeam: { select: { id: true, name: true, logoUrl: true } },
          booking: {
            select: {
              id: true,
              startAt: true,
              endAt: true,
              pitch: {
                select: {
                  name: true,
                  complex: { select: { id: true, name: true, district: true } },
                },
              },
            },
          },
        },
      },
      messages: {
        take: 1,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: { sender: { select: senderSelect } },
      },
      _count: { select: { messages: true } },
    },
  });

  return rooms
    .map(({ messages, ...room }) => ({
      ...room,
      lastMessage: messages[0] ?? null,
    }))
    .sort((a, b) => {
      const timeA = (a.lastMessage?.createdAt ?? a.createdAt).getTime();
      const timeB = (b.lastMessage?.createdAt ?? b.createdAt).getTime();
      return timeB - timeA;
    });
}

export async function listRoomMessages(
  roomId: string,
  requester: ChatRequester,
  query: ListMessagesQuery,
) {
  await assertChatRoomAccess(roomId, requester);

  if (query.cursor) {
    const cursorMsg = await prisma.chatMessage.findUnique({
      where: { id: query.cursor },
      select: { id: true, roomId: true },
    });
    if (!cursorMsg || cursorMsg.roomId !== roomId) {
      throw new AppError(
        400,
        "Cursor tin nhắn không thuộc phòng chat này",
        "INVALID_CURSOR",
      );
    }
  }

  const rows = await prisma.chatMessage.findMany({
    where: { roomId },
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { sender: { select: senderSelect } },
  });

  const hasMore = rows.length > query.limit;
  const sliced = hasMore ? rows.slice(0, query.limit) : rows;
  const nextCursor = hasMore ? (sliced[sliced.length - 1]?.id ?? null) : null;

  return {
    items: sliced.reverse(),
    pagination: {
      limit: query.limit,
      hasMore,
      nextCursor,
    },
  };
}

export async function sendChatMessage(
  roomId: string,
  requester: ChatRequester,
  input: SendMessageInput,
) {
  await assertChatRoomAccess(roomId, requester);

  const message = await prisma.chatMessage.create({
    data: {
      roomId,
      senderId: requester.id,
      content: input.content,
    },
    include: {
      sender: { select: senderSelect },
    },
  });

  // Phát tới toàn bộ client đang ở trong phòng (cả gửi qua REST lẫn Socket.io)
  getIo()?.to(`chat:${roomId}`).emit("chat:message", message);

  return message;
}
