import { UserRole, UserStatus } from "@prisma/client";
import jwt from "jsonwebtoken";
import type { Server, Socket } from "socket.io";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { AppError } from "../../utils/app-error";
import {
  socketRoomSchema,
  socketSendMessageSchema,
  socketTypingSchema,
} from "./chat.schema";
import { assertChatRoomAccess, sendChatMessage } from "./chat.service";

interface SocketUser {
  id: string;
  role: UserRole;
  fullName: string;
}

type AckCallback = (payload: Record<string, unknown>) => void;

function replyAck(ack: unknown, payload: Record<string, unknown>) {
  if (typeof ack === "function") {
    (ack as AckCallback)(payload);
  }
}

function extractToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim().length > 0) {
    return authToken.replace(/^Bearer\s+/i, "").trim();
  }
  const header = socket.handshake.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim();
  }
  return null;
}

function extractUserIdFromPayload(
  decoded: string | jwt.JwtPayload,
): string | null {
  if (typeof decoded === "string") return null;
  if (typeof decoded.sub === "string") return decoded.sub;
  if (typeof decoded.userId === "string") return decoded.userId;
  if (typeof decoded.id === "string") return decoded.id;
  return null;
}

export function registerChatSocketHandlers(io: Server) {
  io.use(async (socket, next) => {
    try {
      const rawToken = extractToken(socket);
      if (!rawToken) {
        return next(new Error("UNAUTHORIZED"));
      }

      // Căn chỉnh tên biến secret / hàm verify nếu auth.middleware.ts dùng helper riêng
      const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET);
      const userId = extractUserIdFromPayload(decoded);
      if (!userId) {
        return next(new Error("INVALID_TOKEN"));
      }

      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, status: true, fullName: true },
      });

      if (!user || user.status !== UserStatus.ACTIVE) {
        return next(new Error("ACCOUNT_UNAVAILABLE"));
      }

      socket.data.user = {
        id: user.id,
        role: user.role,
        fullName: user.fullName,
      } satisfies SocketUser;

      next();
    } catch {
      next(new Error("UNAUTHORIZED"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as SocketUser;
    // Tự join kênh riêng để nhận thông báo real-time (notification:new)
    void socket.join(`user:${user.id}`);

    socket.on("chat:join", async (rawPayload: unknown, ack?: AckCallback) => {
      try {
        const parsed = socketRoomSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return replyAck(ack, {
            ok: false,
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ",
          });
        }

        await assertChatRoomAccess(parsed.data.roomId, user);
        await socket.join(`chat:${parsed.data.roomId}`);
        replyAck(ack, { ok: true, roomId: parsed.data.roomId });
      } catch (err) {
        if (err instanceof AppError) {
          return replyAck(ack, {
            ok: false,
            code: err.code,
            message: err.message,
          });
        }
        replyAck(ack, {
          ok: false,
          code: "INTERNAL_ERROR",
          message: "Lỗi máy chủ",
        });
      }
    });

    socket.on("chat:leave", async (rawPayload: unknown, ack?: AckCallback) => {
      const parsed = socketRoomSchema.safeParse(rawPayload);
      if (!parsed.success) {
        return replyAck(ack, { ok: false, code: "VALIDATION_ERROR" });
      }
      await socket.leave(`chat:${parsed.data.roomId}`);
      replyAck(ack, { ok: true, roomId: parsed.data.roomId });
    });

    socket.on("chat:send", async (rawPayload: unknown, ack?: AckCallback) => {
      try {
        const parsed = socketSendMessageSchema.safeParse(rawPayload);
        if (!parsed.success) {
          return replyAck(ack, {
            ok: false,
            code: "VALIDATION_ERROR",
            message: parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ",
          });
        }

        const message = await sendChatMessage(parsed.data.roomId, user, {
          content: parsed.data.content,
        });
        replyAck(ack, { ok: true, message });
      } catch (err) {
        if (err instanceof AppError) {
          return replyAck(ack, {
            ok: false,
            code: err.code,
            message: err.message,
          });
        }
        replyAck(ack, {
          ok: false,
          code: "INTERNAL_ERROR",
          message: "Lỗi máy chủ",
        });
      }
    });

    socket.on("chat:typing", (rawPayload: unknown) => {
      const parsed = socketTypingSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const roomKey = `chat:${parsed.data.roomId}`;
      if (!socket.rooms.has(roomKey)) return;

      socket.to(roomKey).emit("chat:typing", {
        roomId: parsed.data.roomId,
        userId: user.id,
        fullName: user.fullName,
        isTyping: parsed.data.isTyping,
      });
    });
  });
}
