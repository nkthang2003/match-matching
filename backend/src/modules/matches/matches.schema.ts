import {
  AttendanceResponse,
  CostSplitType,
  MatchMode,
  MatchStatus,
  PlayerPosition,
  SkillLevel,
} from "@prisma/client";
import { z } from "zod";
import { isValidCalendarDate } from "../../utils/vn-time";

export const matchIdParamsSchema = z.object({
  id: z.uuid("ID kèo đấu không hợp lệ"),
});

export const matchRequestParamsSchema = z.object({
  id: z.uuid("ID kèo đấu không hợp lệ"),
  requestId: z.uuid("ID lời mời cáp kèo không hợp lệ"),
});

export const pickupConfigSchema = z.object({
  totalNeeded: z.number().int().min(1, "Cần tuyển ít nhất 1 người").max(30),
  feePerPlayer: z.number().int().min(0).max(5000000).default(0),
  neededPositions: z.array(z.enum(PlayerPosition)).default([]),
  autoApprove: z.boolean().default(false),
  note: z.string().trim().max(500).optional(),
});

export const createMatchSchema = z.object({
  bookingId: z.uuid("ID đơn đặt sân không hợp lệ"),
  hostTeamId: z.uuid("ID đội chủ nhà không hợp lệ"),
  mode: z.enum(MatchMode),
  skillLevel: z.enum(SkillLevel).default(SkillLevel.INTERMEDIATE),
  jerseyColor: z.string().trim().min(1).max(40).optional(),
  costSplitType: z.enum(CostSplitType).default(CostSplitType.SPLIT_50_50),
  description: z.string().trim().max(1000).optional(),
  pickup: pickupConfigSchema.optional(),
});

export const listMatchesQuerySchema = z.object({
  status: z.enum(MatchStatus).optional(),
  mode: z.enum(MatchMode).optional(),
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

export const createMatchRequestSchema = z.object({
  teamId: z.uuid("ID đội thách đấu không hợp lệ"),
  message: z.string().trim().max(500).optional(),
  jerseyColor: z.string().trim().min(1).max(40).optional(),
});

export const submitAttendanceSchema = z.object({
  teamId: z.uuid("ID đội bóng không hợp lệ"),
  response: z.enum(AttendanceResponse),
});

export type CreateMatchInput = z.infer<typeof createMatchSchema>;
export type ListMatchesQuery = z.infer<typeof listMatchesQuerySchema>;
export type CreateMatchRequestInput = z.infer<typeof createMatchRequestSchema>;
export type SubmitAttendanceInput = z.infer<typeof submitAttendanceSchema>;
