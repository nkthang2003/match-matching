import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type { ListMessagesQuery, SendMessageInput } from "./chat.schema";
import * as chatService from "./chat.service";

export async function listMyChatRoomsController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await chatService.listMyChatRooms(req.user);
  res.status(200).json({ items });
}

export async function listRoomMessagesController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { roomId } = res.locals.validated.params as { roomId: string };
  const query = res.locals.validated.query as ListMessagesQuery;
  const result = await chatService.listRoomMessages(roomId, req.user, query);
  res.status(200).json(result);
}

export async function sendMessageController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { roomId } = res.locals.validated.params as { roomId: string };
  const message = await chatService.sendChatMessage(
    roomId,
    req.user,
    req.body as SendMessageInput,
  );
  res.status(201).json({ message });
}
