import { ReviewTargetType } from "@prisma/client";
import { z } from "zod";

export const complexReviewParamsSchema = z.object({
  complexId: z.uuid("ID cụm sân không hợp lệ"),
});

export const playerReviewParamsSchema = z.object({
  userId: z.uuid("ID người chơi không hợp lệ"),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listMyReviewsQuerySchema = z.object({
  scope: z.enum(["given", "received"]).default("given"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createReviewSchema = z.object({
  bookingId: z.uuid("ID đơn đặt sân không hợp lệ"),
  targetType: z.enum(ReviewTargetType),
  targetId: z.uuid("ID đối tượng đánh giá không hợp lệ"),
  rating: z
    .number()
    .int("Điểm đánh giá phải là số nguyên")
    .min(1, "Điểm đánh giá tối thiểu là 1")
    .max(5, "Điểm đánh giá tối đa là 5"),
  comment: z
    .string()
    .trim()
    .max(1000, "Bình luận tối đa 1000 ký tự")
    .optional(),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type ListMyReviewsQuery = z.infer<typeof listMyReviewsQuerySchema>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
