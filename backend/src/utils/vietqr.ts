export interface VietQrBankConfig {
  bankBin: string;
  bankName: string;
  accountNo: string;
  accountName: string;
}

export function getVietQrBankConfig(): VietQrBankConfig {
  return {
    bankBin: process.env.VIETQR_BANK_BIN?.trim() || "970422",
    bankName: process.env.VIETQR_BANK_NAME?.trim() || "MB Bank",
    accountNo: process.env.VIETQR_ACCOUNT_NO?.trim() || "0901234567",
    accountName: process.env.VIETQR_ACCOUNT_NAME?.trim() || "MATCHMAX DEMO",
  };
}

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${id}${len}${value}`;
}

function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function sanitizeTransferContent(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 25);
}

/**
 * Tạo chuỗi VietQR chuẩn EMVCo / NAPAS 247 (chuyển khoản nhanh tới số tài khoản).
 * Các ứng dụng ngân hàng Việt Nam có thể quét trực tiếp mã QR tạo từ chuỗi này.
 */
export function buildVietQrPayload(params: {
  bankBin: string;
  accountNo: string;
  amount: number;
  transferContent: string;
}): string {
  const bankBin = params.bankBin.replace(/\D/g, "");
  const accountNo = params.accountNo.replace(/\s+/g, "");
  const amountInt = Math.max(0, Math.round(params.amount));
  const content = sanitizeTransferContent(params.transferContent);

  const beneficiary = tlv("00", bankBin) + tlv("01", accountNo);
  const merchantAccountInfo =
    tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");

  const additionalData = content ? tlv("08", content) : "";

  const body =
    tlv("00", "01") + // Payload Format Indicator
    tlv("01", amountInt > 0 ? "12" : "11") + // Dynamic QR khi có số tiền
    tlv("38", merchantAccountInfo) + // NAPAS 247 VietQR
    tlv("53", "704") + // VND
    (amountInt > 0 ? tlv("54", String(amountInt)) : "") +
    tlv("58", "VN") +
    (additionalData ? tlv("62", additionalData) : "") +
    "6304";

  return body + crc16CcittFalse(body);
}
