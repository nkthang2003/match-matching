import { ApprovalStatus } from "@prisma/client";
import { z } from "zod";
import { isValidCalendarDate } from "../../utils/vn-time";

const pitchTypeSchema = z.coerce
  .number()
  .int()
  .refine((val) => val === 5 || val === 7 || val === 11, {
    error: "Loại sân chỉ nhận giá trị 5, 7 hoặc 11",
  });

export const complexIdParamsSchema = z.object({
  id: z.uuid("ID cụm sân không hợp lệ"),
});

export const listComplexesQuerySchema = z.object({
  district: z.string().trim().min(1).optional(),
  search: z.string().trim().min(1).optional(),
  pitchType: pitchTypeSchema.optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const availabilityQuerySchema = z.object({
  date: z.string().refine(isValidCalendarDate, {
    error: "date phải có định dạng YYYY-MM-DD hợp lệ",
  }),
  pitchType: pitchTypeSchema.optional(),
});

export const updateComplexApprovalSchema = z.object({
  approvalStatus: z.enum([ApprovalStatus.APPROVED, ApprovalStatus.REJECTED]),
});

export type ListComplexesQuery = z.infer<typeof listComplexesQuerySchema>;
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;
export type UpdateComplexApprovalInput = z.infer<
  typeof updateComplexApprovalSchema
>;
