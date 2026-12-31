const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const VN_WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

const pad2 = (n: number) => String(n).padStart(2, "0");

export function formatVnd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return "Liên hệ";
  }
  const formatted = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${formatted}đ`;
}

export function formatNumberDots(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseDigitsNumber(formatted: string): number {
  const digits = formatted.replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

function toShiftedVnDate(iso: string): Date | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + VN_OFFSET_MS);
}

export function getVnDateString(now: Date = new Date()): string {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return `${vn.getUTCFullYear()}-${pad2(vn.getUTCMonth() + 1)}-${pad2(
    vn.getUTCDate(),
  )}`;
}

export function addDaysToVnDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(
    utc.getUTCDate(),
  )}`;
}

export function getVnDayChipLabel(
  dateStr: string,
  index: number,
): { top: string; bottom: string } {
  const [y, m, d] = dateStr.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const top =
    index === 0 ? "H.nay" : index === 1 ? "Mai" : VN_WEEKDAYS[utc.getUTCDay()];
  return { top, bottom: `${pad2(d)}/${pad2(m)}` };
}

export function formatVnTime(iso: string): string {
  const vn = toShiftedVnDate(iso);
  if (!vn) return "--:--";
  return `${pad2(vn.getUTCHours())}:${pad2(vn.getUTCMinutes())}`;
}

export function formatVnDate(iso: string): string {
  const vn = toShiftedVnDate(iso);
  if (!vn) return "--/--/----";
  return `${pad2(vn.getUTCDate())}/${pad2(
    vn.getUTCMonth() + 1,
  )}/${vn.getUTCFullYear()}`;
}

export function formatVnDateTime(iso: string): string {
  return `${formatVnTime(iso)} · ${formatVnDate(iso)}`;
}

export function formatVnTimeRange(startIso: string, endIso: string): string {
  return `${formatVnTime(startIso)}–${formatVnTime(endIso)} · ${formatVnDate(startIso)}`;
}

export function getDurationMinutes(startIso: string, endIso: string): number {
  const diff = new Date(endIso).getTime() - new Date(startIso).getTime();
  return Math.max(0, Math.round(diff / 60_000));
}

export function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function matchStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    LOOKING_FOR_OPPONENT: "Đang tìm đối thủ",
    SCHEDULED: "Đã lên lịch",
    IN_PROGRESS: "Đang diễn ra",
    COMPLETED: "Đã hoàn thành",
    CANCELLED: "Đã hủy",
  };
  return labels[status] ?? status;
}

export function matchModeLabel(mode: string): string {
  return mode === "INTERNAL" ? "NỘI BỘ" : mode === "VERSUS_TEAM" ? "ĐỐI ĐẦU" : mode;
}

export function pitchSurfaceLabel(surface: string | null | undefined): string {
  const labels: Record<string, string> = {
    ARTIFICIAL_TURF: "Cỏ nhân tạo",
    FUTSAL: "Futsal",
    NATURAL_GRASS: "Cỏ tự nhiên",
  };
  return surface ? (labels[surface] ?? surface) : "";
}

export function skillLevelLabel(level: string | null | undefined): string {
  const labels: Record<string, string> = {
    BEGINNER: "Mới chơi",
    INTERMEDIATE: "Trung bình",
    ADVANCED: "Nâng cao",
    SEMI_PRO: "Bán chuyên",
  };
  return level ? (labels[level] ?? level) : "";
}

export function matchRequestStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    PENDING: "Chờ duyệt",
    ACCEPTED: "Đã chấp nhận",
    REJECTED: "Đã từ chối",
    WITHDRAWN: "Đã rút",
  };
  return labels[status] ?? status;
}

export function pickupStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    OPEN: "Đang mở",
    FULL: "Đã đủ",
    CLOSED: "Đã đóng",
  };
  return labels[status] ?? status;
}
