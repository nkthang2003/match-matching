export interface MomoQrConfig {
  phone: string;
  accountName: string;
  email: string;
}

export function getMomoQrConfig(): MomoQrConfig {
  return {
    phone: process.env.MOMO_PHONE?.trim() || "0901234567",
    accountName: process.env.MOMO_ACCOUNT_NAME?.trim() || "MATCHMAX DEMO",
    email: process.env.MOMO_EMAIL?.trim() || "",
  };
}

function sanitizeField(raw: string): string {
  return raw.replace(/\|/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Tạo chuỗi QR chuyển tiền ví MoMo (định dạng transfer_myqr) để test quét trực tiếp.
 * Lưu ý: Nếu muốn dùng cổng MoMo Business Sandbox chính thức (test-payment.momo.vn),
 * cần cấu hình partnerCode / accessKey / secretKey riêng từ tài khoản MoMo Developer.
 */
export function buildMomoQrPayload(params: {
  phone: string;
  accountName: string;
  email?: string;
  amount: number;
  transferContent: string;
}): string {
  const phone = params.phone.replace(/\D/g, "");
  const name = sanitizeField(params.accountName);
  const email = sanitizeField(params.email ?? "");
  const amount = Math.max(0, Math.round(params.amount));
  const content = sanitizeField(params.transferContent).slice(0, 50);

  return [
    "2",
    "99",
    phone,
    name,
    email,
    "0",
    "0",
    String(amount),
    content,
    "transfer_myqr",
  ].join("|");
}
