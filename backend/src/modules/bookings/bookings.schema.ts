import { BookingStatus } from "@prisma/client";
import { z } from "zod";

export const bookingIdParamsSchema = z.object({
  id: z.uuid("ID đơn đặt sân không hợp lệ"),
});

export const holdBookingSchema = z.object({
  pitchId: z.uuid("ID sân không hợp lệ"),
  startAt: z.iso.datetime({ offset: true }),
  endAt: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(500, "Ghi chú tối đa 500 ký tự").optional(),
});

export const listMyBookingsQuerySchema = z.object({
  status: z.enum(BookingStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type HoldBookingInput = z.infer<typeof holdBookingSchema>;
export type ListMyBookingsQuery = z.infer<typeof listMyBookingsQuerySchema>;
