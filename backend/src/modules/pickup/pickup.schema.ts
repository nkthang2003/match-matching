import { PickupPostStatus, PlayerPosition, SkillLevel } from "@prisma/client";
import { z } from "zod";
import { isValidCalendarDate } from "../../utils/vn-time";

export const pickupPostIdParamsSchema = z.object({
  id: z.uuid("ID bài tuyển vãng lai không hợp lệ"),
});

export const pickupApplicationParamsSchema = z.object({
  id: z.uuid("ID bài tuyển vãng lai không hợp lệ"),
  applicationId: z.uuid("ID đơn đăng ký không hợp lệ"),
});

export const createPickupPostSchema = z.object({
  matchId: z.uuid("ID kèo đấu không hợp lệ"),
  totalNeeded: z.number().int().min(1, "Cần tuyển ít nhất 1 người").max(30),
  feePerPlayer: z.number().int().min(0).max(5000000).default(0),
  neededPositions: z.array(z.enum(PlayerPosition)).default([]),
  autoApprove: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
});

export const updatePickupPostSchema = z.object({
  totalNeeded: z.number().int().min(1).max(30).optional(),
  feePerPlayer: z.number().int().min(0).max(5000000).optional(),
  neededPositions: z.array(z.enum(PlayerPosition)).optional(),
  autoApprove: z.boolean().optional(),
  note: z.string().trim().max(500).optional(),
  status: z.enum([PickupPostStatus.OPEN, PickupPostStatus.CLOSED]).optional(),
});

export const listPickupPostsQuerySchema = z.object({
  status: z.enum(PickupPostStatus).optional(),
  position: z.enum(PlayerPosition).optional(),
  skillLevel: z.enum(SkillLevel).optional(),
  district: z.string().trim().min(1).optional(),
  date: z
    .string()
    .refine(isValidCalendarDate, {
      error: "date phải có định dạng YYYY-MM-DD hợp lệ",
    })
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const applyPickupSchema = z.object({
  position: z.enum(PlayerPosition).optional(),
  positions: z.array(z.enum(PlayerPosition)).optional(),
  note: z.string().trim().max(300).optional(),
});

export const reviewPickupApplicationSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "NO_SHOW"]),
});

export type CreatePickupPostInput = z.infer<typeof createPickupPostSchema>;
export type UpdatePickupPostInput = z.infer<typeof updatePickupPostSchema>;
export type ListPickupPostsQuery = z.infer<typeof listPickupPostsQuerySchema>;
export type ApplyPickupInput = z.infer<typeof applyPickupSchema>;
export type ReviewPickupApplicationInput = z.infer<
  typeof reviewPickupApplicationSchema
>;
