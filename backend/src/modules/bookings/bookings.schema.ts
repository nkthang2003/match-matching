import { BookingStatus, PaymentProvider } from "@prisma/client";
import { z } from "zod";

export const bookingIdParamsSchema = z.object({
  id: z.uuid("ID đơn đặt sân không hợp lệ"),
});

export const paymentIdParamsSchema = z.object({
  paymentId: z.uuid("ID giao dịch thanh toán không hợp lệ"),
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

export const payBookingSchema = z.object({
  provider: z
    .enum([
      PaymentProvider.VIETQR,
      PaymentProvider.VNPAY,
      PaymentProvider.MOMO,
      PaymentProvider.MOCK,
    ])
    .default(PaymentProvider.VIETQR),
});

export const payRemainingSchema = z.object({
  provider: z.enum([PaymentProvider.VIETQR, PaymentProvider.MOMO]),
});

export const mockConfirmPaymentSchema = z.object({
  outcome: z.enum(["SUCCEEDED", "FAILED"]).default("SUCCEEDED"),
  note: z.string().trim().max(255).optional(),
});

export const checkInBookingSchema = z
  .object({
    qrToken: z.string().trim().min(1).optional(),
    bookingCode: z.string().trim().min(1).optional(),
  })
  .refine((val) => Boolean(val.qrToken || val.bookingCode), {
    error: "Cần truyền qrToken hoặc bookingCode để check-in",
  });

export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().max(300, "Lý do hủy tối đa 300 ký tự").optional(),
  })
  .optional();

export type HoldBookingInput = z.infer<typeof holdBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type ListMyBookingsQuery = z.infer<typeof listMyBookingsQuerySchema>;
export type PayBookingInput = z.infer<typeof payBookingSchema>;
export type PayRemainingInput = z.infer<typeof payRemainingSchema>;
export type MockConfirmPaymentInput = z.infer<typeof mockConfirmPaymentSchema>;
export type CheckInBookingInput = z.infer<typeof checkInBookingSchema>;
