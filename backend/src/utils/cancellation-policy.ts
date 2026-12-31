import { RefundStatus } from "@prisma/client";

export interface CancellationRefundCalc {
  hoursBefore: number;
  refundPercent: 0 | 50 | 100;
  refundAmount: number;
  refundStatus: RefundStatus;
  tier: "FULL" | "PARTIAL" | "NONE";
  label: string;
}

/**
 * Chính sách hủy đơn đã xác nhận (CONFIRMED):
 * - Trước giờ đá >= 24 giờ: hoàn 100% số tiền đã thanh toán
 * - Trước giờ đá >= 8 giờ và < 24 giờ: hoàn 50%
 * - Sát giờ (< 8 giờ): mất cọc (0%)
 */
export function calculateCancellationRefund(
  startAt: Date,
  paidAmount: number,
  now: Date = new Date(),
): CancellationRefundCalc {
  const safePaid = Math.max(0, Math.round(paidAmount));
  const hoursBefore = (startAt.getTime() - now.getTime()) / (60 * 60 * 1000);

  let refundPercent: 0 | 50 | 100;
  let tier: "FULL" | "PARTIAL" | "NONE";
  let label: string;

  if (hoursBefore >= 24) {
    refundPercent = 100;
    tier = "FULL";
    label = "Hủy trước 24 giờ · Hoàn 100%";
  } else if (hoursBefore >= 8) {
    refundPercent = 50;
    tier = "PARTIAL";
    label = "Hủy trước 8–24 giờ · Hoàn 50%";
  } else {
    refundPercent = 0;
    tier = "NONE";
    label = "Hủy sát giờ (< 8 giờ) · Mất cọc";
  }

  const refundAmount = Math.round((safePaid * refundPercent) / 100);
  const refundStatus =
    refundAmount > 0 ? RefundStatus.PENDING : RefundStatus.NONE;

  return {
    hoursBefore: Math.max(0, Math.round(hoursBefore * 10) / 10),
    refundPercent,
    refundAmount,
    refundStatus,
    tier,
    label,
  };
}
