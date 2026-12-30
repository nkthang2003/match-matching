import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  CreateReviewInput,
  ListMyReviewsQuery,
  PaginationQuery,
} from "./reviews.schema";
import * as reviewsService from "./reviews.service";

export async function createReviewController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const result = await reviewsService.createReview(
    req.user.id,
    req.body as CreateReviewInput,
  );
  res.status(201).json(result);
}

export async function listComplexReviewsController(
  _req: Request,
  res: Response,
) {
  const { complexId } = res.locals.validated.params as { complexId: string };
  const query = res.locals.validated.query as PaginationQuery;
  const result = await reviewsService.listComplexReviews(complexId, query);
  res.status(200).json(result);
}

export async function listPlayerReviewsController(
  _req: Request,
  res: Response,
) {
  const { userId } = res.locals.validated.params as { userId: string };
  const query = res.locals.validated.query as PaginationQuery;
  const result = await reviewsService.listPlayerReviews(userId, query);
  res.status(200).json(result);
}

export async function listMyReviewsController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const query = res.locals.validated.query as ListMyReviewsQuery;
  const result = await reviewsService.listMyReviews(req.user.id, query);
  res.status(200).json(result);
}

export async function listMyReliabilityLogsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const query = res.locals.validated.query as PaginationQuery;
  const result = await reviewsService.listMyReliabilityLogs(req.user.id, query);
  res.status(200).json(result);
}
