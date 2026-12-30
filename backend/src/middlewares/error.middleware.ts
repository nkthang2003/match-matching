import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AppError } from "../utils/app-error";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({
    code: "NOT_FOUND",
    message: "Endpoint not found",
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      code: "VALIDATION_ERROR",
      message: "Dữ liệu không hợp lệ",
      details: err.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  if (
    err instanceof SyntaxError &&
    "status" in err &&
    err.status === 400 &&
    "body" in err
  ) {
    return res.status(400).json({
      code: "INVALID_JSON",
      message: "Body JSON không hợp lệ",
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({
        code: "CONFLICT",
        message: "Dữ liệu đã tồn tại",
      });
    }
    if (err.code === "P2025") {
      return res.status(404).json({
        code: "NOT_FOUND",
        message: "Không tìm thấy dữ liệu",
      });
    }
    if (err.code === "P2003" || err.code === "P2000") {
      return res.status(400).json({
        code: "BAD_REQUEST",
        message: "Dữ liệu liên kết không hợp lệ",
      });
    }
  }

  console.error(err);
  return res.status(500).json({
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal server error",
  });
}
