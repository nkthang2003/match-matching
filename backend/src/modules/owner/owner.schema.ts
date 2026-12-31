import {
  BookingSource,
  BookingStatus,
  PaymentProvider,
  PitchSurface,
} from "@prisma/client";
import { z } from "zod";
import { isValidCalendarDate } from "../../utils/vn-time";

const openTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ phải theo định dạng HH:mm");

const closeTimeSchema = z
  .string()
  .regex(
    /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/,
    "Giờ đóng cửa phải theo định dạng HH:mm hoặc 24:00",
  );

const pitchTypeSchema = z
  .number()
  .int()
  .refine((val) => val === 5 || val === 7 || val === 11, {
    error: "Loại sân chỉ nhận giá trị 5, 7 hoặc 11",
  });

export const ownerComplexIdParamsSchema = z.object({
  id: z.uuid("ID cụm sân không hợp lệ"),
});

export const ownerPitchIdParamsSchema = z.object({
  pitchId: z.uuid("ID sân không hợp lệ"),
});

export const ownerBookingIdParamsSchema = z.object({
  id: z.uuid("ID đơn đặt sân không hợp lệ"),
});

export const collectPaymentSchema = z.object({
  amount: z
    .number()
    .int("Số tiền phải là số nguyên")
    .positive("Số tiền thu phải lớn hơn 0")
    .max(50000000)
    .optional(),
  method: z.enum([PaymentProvider.CASH, PaymentProvider.OTHER]),
  note: z.string().trim().max(255).optional(),
});

export const createComplexSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  address: z.string().trim().min(5).max(255),
  district: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100).default("TP. Hồ Chí Minh"),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  googleMapsUrl: z.string().trim().max(2000).optional(),
  openTime: openTimeSchema.default("06:00"),
  closeTime: closeTimeSchema.default("23:00"),
  amenities: z.array(z.string().trim().min(1).max(60)).default([]),
  imageUrls: z.array(z.url("URL ảnh không hợp lệ")).default([]),
});

export const updateComplexSchema = createComplexSchema.partial();

export const createPitchSchema = z.object({
  name: z.string().trim().min(1).max(80),
  pitchType: pitchTypeSchema,
  surface: z.enum(PitchSurface).default(PitchSurface.ARTIFICIAL_TURF),
  isActive: z.boolean().default(true),
});

export const updatePitchSchema = createPitchSchema.partial();

export const pricingRuleItemSchema = z.object({
  dayOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
  startTime: openTimeSchema,
  endTime: closeTimeSchema,
  pricePerHour: z.number().int().min(0).max(50000000),
  label: z.string().trim().max(80).optional(),
});

export const replacePricingRulesSchema = z.object({
  rules: z.array(pricingRuleItemSchema).min(1, "Cần ít nhất 1 khung giá"),
});

export const replacePitchLinksSchema = z.object({
  childPitchIds: z.array(z.uuid("ID sân con không hợp lệ")),
});

export const listOwnerBookingsQuerySchema = z.object({
  complexId: z.uuid("ID cụm sân không hợp lệ").optional(),
  status: z.enum(BookingStatus).optional(),
  date: z
    .string()
    .refine(isValidCalendarDate, {
      error: "date phải có định dạng YYYY-MM-DD hợp lệ",
    })
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createManualBookingSchema = z
  .object({
    pitchId: z.uuid("ID sân không hợp lệ"),
    source: z.enum([BookingSource.WALK_IN, BookingSource.OWNER_BLOCK]),
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    guestName: z.string().trim().min(1).max(100).optional(),
    guestPhone: z.string().trim().max(20).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine(
    (val) =>
      val.source !== BookingSource.WALK_IN ||
      Boolean(val.guestName && val.guestName.trim().length > 0),
    { error: "Đơn khách vãng lai (WALK_IN) bắt buộc nhập guestName" },
  );

export type CreateComplexInput = z.infer<typeof createComplexSchema>;
export type UpdateComplexInput = z.infer<typeof updateComplexSchema>;
export type CreatePitchInput = z.infer<typeof createPitchSchema>;
export type UpdatePitchInput = z.infer<typeof updatePitchSchema>;
export type ReplacePricingRulesInput = z.infer<
  typeof replacePricingRulesSchema
>;
export type ReplacePitchLinksInput = z.infer<typeof replacePitchLinksSchema>;
export type ListOwnerBookingsQuery = z.infer<
  typeof listOwnerBookingsQuerySchema
>;
export const ownerRevenueQuerySchema = z.object({
  period: z.enum(["day", "week", "month"]).default("week"),
  complexId: z.uuid("ID cụm sân không hợp lệ").optional(),
});

export type CreateManualBookingInput = z.infer<
  typeof createManualBookingSchema
>;
export type CollectPaymentInput = z.infer<typeof collectPaymentSchema>;
export type OwnerRevenueQuery = z.infer<typeof ownerRevenueQuerySchema>;
