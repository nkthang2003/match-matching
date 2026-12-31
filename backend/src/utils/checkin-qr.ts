import crypto from "crypto";
import { env } from "../config/env";

const QR_PREFIX = "MMCI1";
export const CHECKIN_QR_STEP_MS = 2 * 60 * 1000; // Đổi mã mỗi 2 phút
const CHECKIN_QR_GRACE_MS = 15 * 1000; // Ân hạn 15 giây khi vừa chuyển chu kỳ

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getCheckInQrSecret(): string {
  return process.env.CHECKIN_QR_SECRET?.trim() || env.JWT_ACCESS_SECRET;
}

function signIssuedAt(
  bookingId: string,
  qrToken: string,
  issuedAtSec: number,
): string {
  return crypto
    .createHmac("sha256", getCheckInQrSecret())
    .update(`${bookingId}:${qrToken}:${issuedAtSec}`)
    .digest("base64url")
    .slice(0, 22);
}

export interface DynamicCheckInQr {
  qrPayload: string;
  expiresAt: string;
  refreshIntervalSeconds: number;
}

export interface ParsedDynamicCheckInQr {
  bookingId: string;
  issuedAtSec: number;
  sig: string;
}

export function isDynamicCheckInQrPayload(raw: string): boolean {
  return raw.startsWith(`${QR_PREFIX}.`);
}

export function generateDynamicCheckInQr(
  bookingId: string,
  qrToken: string,
  nowMs: number = Date.now(),
): DynamicCheckInQr {
  const issuedAtSec = Math.floor(nowMs / 1000);
  const expiresAtMs = issuedAtSec * 1000 + CHECKIN_QR_STEP_MS;
  const sig = signIssuedAt(bookingId, qrToken, issuedAtSec);

  return {
    qrPayload: `${QR_PREFIX}.${bookingId}.${issuedAtSec}.${sig}`,
    expiresAt: new Date(expiresAtMs).toISOString(),
    refreshIntervalSeconds: Math.round(CHECKIN_QR_STEP_MS / 1000),
  };
}

export function parseDynamicCheckInQr(
  raw: string,
): ParsedDynamicCheckInQr | null {
  const parts = raw.trim().split(".");
  if (parts.length !== 4 || parts[0] !== QR_PREFIX) return null;
  const [, bookingId, issuedStr, sig] = parts;
  if (!UUID_REGEX.test(bookingId)) return null;
  if (!/^\d+$/.test(issuedStr)) return null;
  if (!sig || sig.length !== 22) return null;
  const issuedAtSec = Number(issuedStr);
  if (!Number.isSafeInteger(issuedAtSec)) return null;
  return { bookingId, issuedAtSec, sig };
}

export function verifyDynamicCheckInQr(
  parsed: ParsedDynamicCheckInQr,
  qrToken: string,
  nowMs: number = Date.now(),
): "VALID" | "EXPIRED" | "INVALID" {
  const expectedSig = signIssuedAt(
    parsed.bookingId,
    qrToken,
    parsed.issuedAtSec,
  );
  const actualBuf = Buffer.from(parsed.sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return "INVALID";
  }

  const ageMs = nowMs - parsed.issuedAtSec * 1000;

  if (ageMs < -CHECKIN_QR_GRACE_MS) {
    return "INVALID";
  }
  if (ageMs > CHECKIN_QR_STEP_MS + CHECKIN_QR_GRACE_MS) {
    return "EXPIRED";
  }
  return "VALID";
}
