import { compare, hash } from "bcryptjs";
import { Prisma, UserRole, UserStatus } from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/app-error";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../../utils/jwt";
import type {
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from "./auth.schema";

const SALT_ROUNDS = 10;

const publicUserSelect = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  avatarUrl: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  playerProfile: true,
} satisfies Prisma.UserSelect;

function getDuplicateFieldMessage(
  err: Prisma.PrismaClientKnownRequestError,
): string {
  const target = err.meta?.target;
  const targetText = Array.isArray(target)
    ? target.join(",")
    : String(target ?? "");
  if (targetText.includes("phone")) {
    return "Số điện thoại đã được sử dụng";
  }
  return "Email đã được đăng ký";
}

export async function register(input: RegisterInput) {
  const passwordHash = await hash(input.password, SALT_ROUNDS);

  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          phone: input.phone,
          passwordHash,
          fullName: input.fullName,
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
          playerProfile: { create: {} },
        },
        select: publicUserSelect,
      });

      const accessToken = signAccessToken(user.id, user.role);
      const refresh = signRefreshToken(user.id);

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(refresh.token),
          expiresAt: refresh.expiresAt,
        },
      });

      return {
        user,
        tokens: {
          accessToken,
          refreshToken: refresh.token,
        },
      };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(409, getDuplicateFieldMessage(err), "CONFLICT");
    }
    throw err;
  }
}

export async function login(input: LoginInput) {
  const userWithPassword = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      ...publicUserSelect,
      passwordHash: true,
    },
  });

  if (!userWithPassword) {
    throw new AppError(
      401,
      "Email hoặc mật khẩu không chính xác",
      "INVALID_CREDENTIALS",
    );
  }

  const matched = await compare(input.password, userWithPassword.passwordHash);
  if (!matched) {
    throw new AppError(
      401,
      "Email hoặc mật khẩu không chính xác",
      "INVALID_CREDENTIALS",
    );
  }

  if (userWithPassword.status !== UserStatus.ACTIVE) {
    throw new AppError(403, "Tài khoản đã bị tạm khóa", "ACCOUNT_SUSPENDED");
  }

  const { passwordHash: _passwordHash, ...user } = userWithPassword;
  const accessToken = signAccessToken(user.id, user.role);
  const refresh = signRefreshToken(user.id);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refresh.token),
      expiresAt: refresh.expiresAt,
    },
  });

  return {
    user,
    tokens: {
      accessToken,
      refreshToken: refresh.token,
    },
  };
}

export async function refreshTokens(rawRefreshToken: string) {
  const payload = verifyRefreshToken(rawRefreshToken);
  const tokenHash = hashToken(rawRefreshToken);

  const stored = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: { select: { id: true, role: true, status: true } },
    },
  });

  if (!stored || stored.userId !== payload.sub) {
    throw new AppError(
      401,
      "Refresh token không hợp lệ",
      "INVALID_REFRESH_TOKEN",
    );
  }

  if (stored.revokedAt !== null) {
    await prisma.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(
      401,
      "Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại",
      "REFRESH_TOKEN_REUSED",
    );
  }

  if (stored.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      401,
      "Refresh token đã hết hạn",
      "REFRESH_TOKEN_EXPIRED",
    );
  }

  if (stored.user.status !== UserStatus.ACTIVE) {
    throw new AppError(403, "Tài khoản đã bị tạm khóa", "ACCOUNT_SUSPENDED");
  }

  const nextAccessToken = signAccessToken(stored.user.id, stored.user.role);
  const nextRefresh = signRefreshToken(stored.user.id);

  await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw new AppError(
        401,
        "Refresh token đã được sử dụng",
        "REFRESH_TOKEN_REUSED",
      );
    }

    await tx.refreshToken.create({
      data: {
        userId: stored.user.id,
        tokenHash: hashToken(nextRefresh.token),
        expiresAt: nextRefresh.expiresAt,
      },
    });
  });

  return {
    tokens: {
      accessToken: nextAccessToken,
      refreshToken: nextRefresh.token,
    },
  };
}

export async function logout(rawRefreshToken: string) {
  await prisma.refreshToken.updateMany({
    where: {
      tokenHash: hashToken(rawRefreshToken),
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

export async function updateProfile(
  userId: string,
  input: UpdateProfileInput,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.fullName !== undefined
            ? { fullName: input.fullName }
            : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.avatarUrl !== undefined
            ? { avatarUrl: input.avatarUrl }
            : {}),
        },
      });

      if (
        input.skillLevel !== undefined ||
        input.preferredPositions !== undefined
      ) {
        await tx.playerProfile.upsert({
          where: { userId },
          create: {
            userId,
            ...(input.skillLevel !== undefined
              ? { skillLevel: input.skillLevel }
              : {}),
            ...(input.preferredPositions !== undefined
              ? { preferredPositions: input.preferredPositions }
              : {}),
          },
          update: {
            ...(input.skillLevel !== undefined
              ? { skillLevel: input.skillLevel }
              : {}),
            ...(input.preferredPositions !== undefined
              ? { preferredPositions: input.preferredPositions }
              : {}),
          },
        });
      }

      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          ...publicUserSelect,
          _count: {
            select: {
              captainedTeams: true,
              ownedComplexes: true,
            },
          },
        },
      });
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new AppError(
        409,
        getDuplicateFieldMessage(err),
        "CONFLICT",
      );
    }
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      throw new AppError(404, "Không tìm thấy người dùng", "NOT_FOUND");
    }
    throw err;
  }
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...publicUserSelect,
      _count: {
        select: {
          captainedTeams: true,
          ownedComplexes: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, "Không tìm thấy người dùng", "NOT_FOUND");
  }

  return user;
}
