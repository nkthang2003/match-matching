import { z } from "zod";

export const notificationIdParamsSchema = z.object({
  id: z.uuid("ID thông báo không hợp lệ"),
});

export const listNotificationsQuerySchema = z.object({
  isRead: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type ListNotificationsQuery = z.infer<
  typeof listNotificationsQuerySchema
>;
