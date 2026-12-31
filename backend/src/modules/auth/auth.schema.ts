import { z } from "zod";

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Email không hợp lệ"));

const optionalPhoneSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
  z
    .string()
    .trim()
    .regex(/^(\+84|0)\d{9,10}$/, "Số điện thoại không hợp lệ")
    .optional(),
);

export const registerSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(8, "Mật khẩu tối thiểu 8 ký tự")
    .max(72, "Mật khẩu tối đa 72 ký tự"),
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên tối thiểu 2 ký tự")
    .max(100, "Họ tên tối đa 100 ký tự"),
  phone: optionalPhoneSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(1, "Thiếu refreshToken"),
});

export const logoutSchema = z.object({
  refreshToken: z.string().trim().min(1, "Thiếu refreshToken"),
});

const updatePhoneSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? null : value,
  z
    .string()
    .trim()
    .regex(/^(\+84|0)\d{9,10}$/, "Số điện thoại không hợp lệ")
    .nullable(),
);

const avatarValueSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      val.startsWith("preset:") ||
      /^https?:\/\/\S+$/i.test(val),
    "Ảnh đại diện không hợp lệ",
  )
  .nullable();

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Họ tên tối thiểu 2 ký tự")
      .max(100, "Họ tên tối đa 100 ký tự")
      .optional(),
    phone: updatePhoneSchema.optional(),
    avatarUrl: avatarValueSchema.optional(),
    skillLevel: z
      .enum(["BEGINNER", "INTERMEDIATE", "ADVANCED", "SEMI_PRO"])
      .optional(),
    preferredPositions: z
      .array(z.enum(["GK", "DF", "MF", "FW"]))
      .max(4, "Chỉ có tối đa 4 vị trí")
      .transform((positions) => [...new Set(positions)])
      .optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: "Cần cung cấp ít nhất một trường để cập nhật",
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
