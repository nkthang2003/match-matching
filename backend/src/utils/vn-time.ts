import type { PitchPricingRule } from "@prisma/client";
import { AppError } from "./app-error";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_MINUTE = 60 * 1000;

export interface PricingSegment {
  startTime: string;
  endTime: string;
  minutes: number;
  pricePerHour: number;
  amount: number;
  label: string | null;
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === dateStr
  );
}

export function toVnDateString(date: Date): string {
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function getVnDayOfWeek(dateStr: string): number {
  return new Date(`${dateStr}T12:00:00+07:00`).getUTCDay();
}

export function getVnMinutesOfDay(date: Date): number {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export function parseTimeToMinutes(hhmm: string): number {
  const [hh, mm] = hhmm.split(":").map(Number);
  return hh * 60 + mm;
}

export function formatMinutesToHHmm(minutes: number): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function vnDateTimeFromMinutes(dateStr: string, minutes: number): Date {
  const dayStart = new Date(`${dateStr}T00:00:00+07:00`).getTime();
  return new Date(dayStart + minutes * MS_PER_MINUTE);
}

export function findRuleForMinute(
  rules: PitchPricingRule[],
  dayOfWeek: number,
  minute: number,
): PitchPricingRule | undefined {
  return rules.find(
    (rule) =>
      rule.dayOfWeek.includes(dayOfWeek) &&
      parseTimeToMinutes(rule.startTime) <= minute &&
      parseTimeToMinutes(rule.endTime) > minute,
  );
}

export function calculatePriceForRange(
  rules: PitchPricingRule[],
  startAt: Date,
  endAt: Date,
): { totalAmount: number; breakdown: PricingSegment[] } {
  const dateStr = toVnDateString(startAt);
  const dayOfWeek = getVnDayOfWeek(dateStr);
  const startMin = getVnMinutesOfDay(startAt);
  const durationMin = Math.round(
    (endAt.getTime() - startAt.getTime()) / MS_PER_MINUTE,
  );
  const endMin = startMin + durationMin;

  if (endMin > 1440) {
    throw new AppError(
      400,
      "Chưa hỗ trợ đặt sân qua nửa đêm (00:00)",
      "CROSS_DAY_BOOKING_NOT_SUPPORTED",
    );
  }

  const dayRules = rules.filter((r) => r.dayOfWeek.includes(dayOfWeek));
  const boundarySet = new Set<number>([startMin, endMin]);
  for (const rule of dayRules) {
    const rs = parseTimeToMinutes(rule.startTime);
    const re = parseTimeToMinutes(rule.endTime);
    if (rs > startMin && rs < endMin) boundarySet.add(rs);
    if (re > startMin && re < endMin) boundarySet.add(re);
  }

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  const breakdown: PricingSegment[] = [];
  let rawTotal = 0;

  for (let i = 0; i < boundaries.length - 1; i++) {
    const segStart = boundaries[i];
    const segEnd = boundaries[i + 1];
    const rule = dayRules.find(
      (r) =>
        parseTimeToMinutes(r.startTime) <= segStart &&
        parseTimeToMinutes(r.endTime) >= segEnd,
    );

    if (!rule) {
      throw new AppError(
        400,
        `Khung giờ ${formatMinutesToHHmm(segStart)}–${formatMinutesToHHmm(segEnd)} chưa được cấu hình bảng giá`,
        "PRICING_NOT_CONFIGURED",
      );
    }

    const minutes = segEnd - segStart;
    const rawAmount = (minutes / 60) * rule.pricePerHour;
    rawTotal += rawAmount;

    breakdown.push({
      startTime: formatMinutesToHHmm(segStart),
      endTime: formatMinutesToHHmm(segEnd),
      minutes,
      pricePerHour: rule.pricePerHour,
      amount: Math.round(rawAmount),
      label: rule.label,
    });
  }

  return {
    totalAmount: Math.round(rawTotal),
    breakdown,
  };
}
