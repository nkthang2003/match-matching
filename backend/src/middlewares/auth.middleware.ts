import type { NextFunction, Request, Response } from "express";
import { UserRole, UserStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { AppError } from "../utils/app-error";
import { verifyAccessToken } from "../utils/jwt";

export interface AuthUser {
  id: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, "Thiếu access token", "UNAUTHORIZED");
  }

  const payload = verifyAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, status: true },
  });

  if (!user) {
    throw new AppError(401, "Tài khoản không tồn tại", "UNAUTHORIZED");
  }

  if (user.status !== UserStatus.ACTIVE) {
    throw new AppError(403, "Tài khoản đã bị tạm khóa", "ACCOUNT_SUSPENDED");
  }

  req.user = { id: user.id, role: user.role };
  next();
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next();
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next();
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, status: true },
    });
    if (user && user.status === UserStatus.ACTIVE) {
      req.user = { id: user.id, role: user.role };
    }
  } catch {
    // Token không hợp lệ/hết hạn thì xem như khách chưa đăng nhập
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw new AppError(
        403,
        "Bạn không có quyền thực hiện thao tác này",
        "FORBIDDEN",
      );
    }
    next();
  };
}
