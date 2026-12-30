import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  listMyChatRoomsController,
  listRoomMessagesController,
  sendMessageController,
} from "./chat.controller";
import {
  chatRoomIdParamsSchema,
  listMessagesQuerySchema,
  sendMessageSchema,
} from "./chat.schema";

export const chatRouter = Router();

chatRouter.use(requireAuth);

chatRouter.get("/rooms", listMyChatRoomsController);
chatRouter.get(
  "/rooms/:roomId/messages",
  validate({ params: chatRoomIdParamsSchema, query: listMessagesQuerySchema }),
  listRoomMessagesController,
);
chatRouter.post(
  "/rooms/:roomId/messages",
  validate({ params: chatRoomIdParamsSchema, body: sendMessageSchema }),
  sendMessageController,
);
