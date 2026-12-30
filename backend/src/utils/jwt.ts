import crypto from "crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import { UserRole } from "@prisma/client";
import { env } from "../config/env";
import { AppError } from "./app-error";

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: "refresh";
}

const VALID_ROLES = new Set<string>(Object.values(UserRole));

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(userId: string, role: UserRole): string {
  const payload: AccessTokenPayload = {
    sub: userId,
    role,
    type: "access",
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function signRefreshToken(userId: string): {
  token: string;
  expiresAt: Date;
} {
  const payload: RefreshTokenPayload = {
    sub: userId,
    jti: crypto.randomUUID(),
    type: "refresh",
  };
  const token = jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  });
  const decoded = jwt.decode(token);
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    typeof decoded.exp !== "number"
  ) {
    throw new Error("Không thể đọc thời hạn của refresh token");
  }
  return { token, expiresAt: new Date(decoded.exp * 1000) };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      decoded.type !== "access" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.role !== "string" ||
      !VALID_ROLES.has(decoded.role)
    ) {
      throw new AppError(401, "Access token không hợp lệ", "INVALID_TOKEN");
    }
    return {
      sub: decoded.sub,
      role: decoded.role as UserRole,
      type: "access",
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(401, "Access token đã hết hạn", "TOKEN_EXPIRED");
    }
    throw new AppError(401, "Access token không hợp lệ", "INVALID_TOKEN");
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET);
    if (
      typeof decoded !== "object" ||
      decoded === null ||
      decoded.type !== "refresh" ||
      typeof decoded.sub !== "string" ||
      typeof decoded.jti !== "string"
    ) {
      throw new AppError(
        401,
        "Refresh token không hợp lệ",
        "INVALID_REFRESH_TOKEN",
      );
    }
    return {
      sub: decoded.sub,
      jti: decoded.jti,
      type: "refresh",
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw new AppError(
        401,
        "Refresh token đã hết hạn",
        "REFRESH_TOKEN_EXPIRED",
      );
    }
    throw new AppError(
      401,
      "Refresh token không hợp lệ",
      "INVALID_REFRESH_TOKEN",
    );
  }
}
