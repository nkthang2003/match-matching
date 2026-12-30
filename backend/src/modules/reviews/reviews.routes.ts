import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  createReviewController,
  listComplexReviewsController,
  listMyReliabilityLogsController,
  listMyReviewsController,
  listPlayerReviewsController,
} from "./reviews.controller";
import {
  complexReviewParamsSchema,
  createReviewSchema,
  listMyReviewsQuerySchema,
  paginationQuerySchema,
  playerReviewParamsSchema,
} from "./reviews.schema";

export const reviewsRouter = Router();

reviewsRouter.get(
  "/me",
  requireAuth,
  validate({ query: listMyReviewsQuerySchema }),
  listMyReviewsController,
);
reviewsRouter.get(
  "/me/reliability-logs",
  requireAuth,
  validate({ query: paginationQuerySchema }),
  listMyReliabilityLogsController,
);
reviewsRouter.post(
  "/",
  requireAuth,
  validate({ body: createReviewSchema }),
  createReviewController,
);
reviewsRouter.get(
  "/complexes/:complexId",
  validate({ params: complexReviewParamsSchema, query: paginationQuerySchema }),
  listComplexReviewsController,
);
reviewsRouter.get(
  "/players/:userId",
  validate({ params: playerReviewParamsSchema, query: paginationQuerySchema }),
  listPlayerReviewsController,
);
