import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  RegisterInput,
  UpdateProfileInput,
} from "./auth.schema";
import * as authService from "./auth.service";

export async function registerController(req: Request, res: Response) {
  const result = await authService.register(req.body as RegisterInput);
  res.status(201).json(result);
}

export async function loginController(req: Request, res: Response) {
  const result = await authService.login(req.body as LoginInput);
  res.status(200).json(result);
}

export async function refreshController(req: Request, res: Response) {
  const { refreshToken } = req.body as RefreshTokenInput;
  const result = await authService.refreshTokens(refreshToken);
  res.status(200).json(result);
}

export async function logoutController(req: Request, res: Response) {
  const { refreshToken } = req.body as LogoutInput;
  await authService.logout(refreshToken);
  res.status(200).json({ message: "Đăng xuất thành công" });
}

export async function meController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const user = await authService.getMe(req.user.id);
  res.status(200).json({ user });
}

export async function updateProfileController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const user = await authService.updateProfile(
    req.user.id,
    req.body as UpdateProfileInput,
  );
  res.status(200).json({ user });
}
