import { z } from "zod";

export const chatRoomIdParamsSchema = z.object({
  roomId: z.uuid("ID phòng chat không hợp lệ"),
});

export const listMessagesQuerySchema = z.object({
  cursor: z.uuid("ID tin nhắn cursor không hợp lệ").optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Nội dung tin nhắn không được để trống")
    .max(2000, "Nội dung tin nhắn tối đa 2000 ký tự"),
});

export const socketRoomSchema = z.object({
  roomId: z.uuid("ID phòng chat không hợp lệ"),
});

export const socketSendMessageSchema = z.object({
  roomId: z.uuid("ID phòng chat không hợp lệ"),
  content: z.string().trim().min(1).max(2000),
});

export const socketTypingSchema = z.object({
  roomId: z.uuid("ID phòng chat không hợp lệ"),
  isTyping: z.boolean(),
});

export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
