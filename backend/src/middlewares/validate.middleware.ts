import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/app-error";

interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    const validated: Record<string, unknown> = {};

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body ?? {});
      if (!parsed.success) {
        const issues = parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        const friendlyMessage =
          issues[0]?.message?.trim() ||
          "Thông tin bạn nhập chưa đúng định dạng, vui lòng kiểm tra lại.";
        return next(
          new AppError(400, friendlyMessage, "VALIDATION_ERROR", issues),
        );
      }
      req.body = parsed.data;
      validated.body = parsed.data;
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        const friendlyMessage =
          issues[0]?.message?.trim() ||
          "Thông tin lọc chưa hợp lệ, vui lòng kiểm tra lại.";
        return next(
          new AppError(400, friendlyMessage, "VALIDATION_ERROR", issues),
        );
      }
      validated.query = parsed.data;
    }

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        const issues = parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        }));
        const friendlyMessage =
          issues[0]?.message?.trim() ||
          "Đường dẫn hoặc mã dữ liệu không hợp lệ.";
        return next(
          new AppError(400, friendlyMessage, "VALIDATION_ERROR", issues),
        );
      }
      validated.params = parsed.data;
    }

    res.locals.validated = validated;
    return next();
  };
}
