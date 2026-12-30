import { Expo } from "expo-server-sdk";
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

export const registerDeviceTokenBodySchema = z.object({
  expoPushToken: z
    .string()
    .trim()
    .refine((token) => Expo.isExpoPushToken(token), "Expo push token không hợp lệ"),
  platform: z.enum(["ios", "android"]),
});

export const unregisterDeviceTokenBodySchema = z.object({
  expoPushToken: z.string().trim().min(1),
});

export type RegisterDeviceTokenInput = z.infer<
  typeof registerDeviceTokenBodySchema
>;
export type UnregisterDeviceTokenInput = z.infer<
  typeof unregisterDeviceTokenBodySchema
>;
