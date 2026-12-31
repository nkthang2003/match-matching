import {
  ApprovalStatus,
  BookingSource,
  BookingStatus,
  MatchMode,
  MatchStatus,
  PitchSurface,
  RefundStatus,
  UserRole,
  UserStatus,
} from "@prisma/client";
import { z } from "zod";
import { isValidCalendarDate } from "../../utils/vn-time";

const paginationSchema = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const adminIdParamsSchema = z.object({
  id: z.uuid("ID không hợp lệ"),
});

export const adminPitchIdParamsSchema = z.object({
  pitchId: z.uuid("ID sân không hợp lệ"),
});

export const adminListComplexesQuerySchema = z.object({
  status: z.enum(ApprovalStatus).optional(),
  district: z.string().trim().max(100).optional(),
  ownerId: z.uuid("ID chủ sân không hợp lệ").optional(),
  search: z.string().trim().max(120).optional(),
  ...paginationSchema,
});

export const adminUpdateComplexApprovalSchema = z.object({
  approvalStatus: z.enum(ApprovalStatus),
});

export const adminUpdateComplexSchema = z.object({
  ownerId: z.uuid("ID chủ sân không hợp lệ").optional(),
  name: z.string().trim().min(2).max(120).optional(),
  address: z.string().trim().min(5).max(255).optional(),
  district: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  googleMapsUrl: z.string().trim().max(2000).optional(),
  openTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ mở cửa phải theo định dạng HH:mm")
    .optional(),
  closeTime: z
    .string()
    .regex(
      /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/,
      "Giờ đóng cửa phải theo định dạng HH:mm hoặc 24:00",
    )
    .optional(),
});

const pitchTypeSchema = z
  .number()
  .int()
  .refine((val) => val === 5 || val === 7 || val === 11, {
    error: "Loại sân chỉ nhận giá trị 5, 7 hoặc 11",
  });

const createComplexPitchItemSchema = z.object({
  name: z.string().trim().min(1, "Tên sân không được để trống").max(80),
  pitchType: pitchTypeSchema,
  surface: z.enum(PitchSurface).default(PitchSurface.ARTIFICIAL_TURF),
  isActive: z.boolean().default(true),
  pricePerHour: z.number().int().min(0).max(50000000).optional(),
  childNames: z.array(z.string().trim().min(1)).default([]),
});

export const adminCreateComplexSchema = z.object({
  ownerId: z.uuid("ID chủ sân không hợp lệ"),
  name: z.string().trim().min(2, "Tên cụm sân tối thiểu 2 ký tự").max(120),
  address: z.string().trim().min(5, "Địa chỉ tối thiểu 5 ký tự").max(255),
  district: z.string().trim().min(2, "Vui lòng nhập quận/huyện").max(100),
  city: z.string().trim().min(2).max(100).default("TP. Hồ Chí Minh"),
  description: z.string().trim().max(1000).optional(),
  lat: z.number().min(-90).max(90).default(10.8231),
  lng: z.number().min(-180).max(180).default(106.6297),
  googleMapsUrl: z.string().trim().max(2000).optional(),
  openTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ mở cửa phải theo định dạng HH:mm")
    .default("06:00"),
  closeTime: z
    .string()
    .regex(
      /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/,
      "Giờ đóng cửa phải theo định dạng HH:mm hoặc 24:00",
    )
    .default("23:00"),
  amenities: z.array(z.string().trim().min(1).max(60)).default([]),
  approvalStatus: z.enum(ApprovalStatus).default(ApprovalStatus.APPROVED),
  pitches: z.array(createComplexPitchItemSchema).default([]),
});

export const adminCreatePitchSchema = z.object({
  name: z.string().trim().min(1, "Tên sân không được để trống").max(80),
  pitchType: pitchTypeSchema,
  surface: z.enum(PitchSurface).default(PitchSurface.ARTIFICIAL_TURF),
  isActive: z.boolean().default(true),
  pricePerHour: z.number().int().min(0).max(50000000).optional(),
});

export const adminUpdatePitchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    pitchType: pitchTypeSchema.optional(),
    surface: z.enum(PitchSurface).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Cần ít nhất một trường để cập nhật",
  });

export const adminReplacePitchLinksSchema = z.object({
  childPitchIds: z.array(z.uuid("ID sân con không hợp lệ")),
});

const pricingRuleItemSchema = z.object({
  dayOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ bắt đầu phải theo định dạng HH:mm"),
  endTime: z
    .string()
    .regex(
      /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/,
      "Giờ kết thúc phải theo định dạng HH:mm hoặc 24:00",
    ),
  pricePerHour: z.number().int().min(0).max(50000000),
  label: z.string().trim().max(80).optional(),
});

export const adminReplacePricingRulesSchema = z.object({
  rules: z.array(pricingRuleItemSchema).min(1, "Cần ít nhất 1 khung giá"),
});

export const adminListUsersQuerySchema = z.object({
  role: z.enum(UserRole).optional(),
  status: z.enum(UserStatus).optional(),
  search: z.string().trim().max(120).optional(),
  ...paginationSchema,
});

export const adminCreateUserSchema = z.object({
  fullName: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự").max(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Email không hợp lệ")),
  phone: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^(\+84|0)\d{9,10}$/, "Số điện thoại không hợp lệ")
      .optional(),
  ),
  password: z
    .string()
    .min(8, "Mật khẩu tối thiểu 8 ký tự")
    .max(72, "Mật khẩu tối đa 72 ký tự"),
  role: z.enum(UserRole).default(UserRole.OWNER),
});

export const adminUpdateUserSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Họ tên tối thiểu 2 ký tự")
      .max(100)
      .optional(),
    phone: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z
        .string()
        .trim()
        .regex(/^(\+84|0)\d{9,10}$/, "Số điện thoại không hợp lệ")
        .nullable()
        .optional(),
    ),
    role: z.enum(UserRole).optional(),
    status: z.enum(UserStatus).optional(),
    reliabilityScore: z.number().int().min(0).max(100).optional(),
    reliabilityReason: z.string().trim().max(200).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Cần ít nhất một trường để cập nhật",
  });

export const adminListMatchesQuerySchema = z.object({
  status: z.enum(MatchStatus).optional(),
  mode: z.enum(MatchMode).optional(),
  search: z.string().trim().max(120).optional(),
  ...paginationSchema,
});

export const adminUpdateMatchStatusSchema = z.object({
  status: z.enum(MatchStatus),
});

export const adminListBookingsQuerySchema = z.object({
  status: z.enum(BookingStatus).optional(),
  source: z.enum(BookingSource).optional(),
  refundStatus: z.enum(RefundStatus).optional(),
  complexId: z.uuid("ID cụm sân không hợp lệ").optional(),
  date: z
    .string()
    .refine(isValidCalendarDate, {
      error: "date phải có định dạng YYYY-MM-DD hợp lệ",
    })
    .optional(),
  search: z.string().trim().max(120).optional(),
  ...paginationSchema,
});

export const adminUpdateBookingRefundSchema = z.object({
  refundStatus: z.enum([RefundStatus.COMPLETED, RefundStatus.REJECTED]),
  note: z.string().trim().max(255).optional(),
});

export type AdminListComplexesQuery = z.infer<
  typeof adminListComplexesQuerySchema
>;
export type AdminCreateComplexInput = z.infer<typeof adminCreateComplexSchema>;
export type AdminUpdateComplexInput = z.infer<typeof adminUpdateComplexSchema>;
export type AdminCreatePitchInput = z.infer<typeof adminCreatePitchSchema>;
export type AdminUpdatePitchInput = z.infer<typeof adminUpdatePitchSchema>;
export type AdminReplacePricingRulesInput = z.infer<
  typeof adminReplacePricingRulesSchema
>;
export type AdminListUsersQuery = z.infer<typeof adminListUsersQuerySchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
export type AdminListMatchesQuery = z.infer<typeof adminListMatchesQuerySchema>;
export type AdminListBookingsQuery = z.infer<
  typeof adminListBookingsQuerySchema
>;
export type AdminUpdateBookingRefundInput = z.infer<
  typeof adminUpdateBookingRefundSchema
>;
