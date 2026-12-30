import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().pipe(z.email("Email không hợp lệ")),
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự"),
  phone: z
    .string()
    .trim()
    .regex(/^\+?\d{9,15}$/, "Số điện thoại không hợp lệ"),
  email: z.string().trim().pipe(z.email("Email không hợp lệ")),
  password: z.string().min(8, "Mật khẩu tối thiểu 8 ký tự"),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
