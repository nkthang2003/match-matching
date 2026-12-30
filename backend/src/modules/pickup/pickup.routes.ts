import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  applyToPickupPostController,
  cancelMyPickupApplicationController,
  createPickupPostController,
  getPickupPostByIdController,
  listMyPickupApplicationsController,
  listPickupApplicationsController,
  listPickupPostsController,
  reviewPickupApplicationController,
  updatePickupPostController,
} from "./pickup.controller";
import {
  applyPickupSchema,
  createPickupPostSchema,
  listPickupPostsQuerySchema,
  pickupApplicationParamsSchema,
  pickupPostIdParamsSchema,
  reviewPickupApplicationSchema,
  updatePickupPostSchema,
} from "./pickup.schema";

export const pickupRouter = Router();

pickupRouter.get(
  "/",
  validate({ query: listPickupPostsQuerySchema }),
  listPickupPostsController,
);
pickupRouter.get(
  "/me/applications",
  requireAuth,
  listMyPickupApplicationsController,
);
pickupRouter.post(
  "/",
  requireAuth,
  validate({ body: createPickupPostSchema }),
  createPickupPostController,
);
pickupRouter.get(
  "/:id",
  validate({ params: pickupPostIdParamsSchema }),
  getPickupPostByIdController,
);
pickupRouter.patch(
  "/:id",
  requireAuth,
  validate({ params: pickupPostIdParamsSchema, body: updatePickupPostSchema }),
  updatePickupPostController,
);
pickupRouter.post(
  "/:id/apply",
  requireAuth,
  validate({ params: pickupPostIdParamsSchema, body: applyPickupSchema }),
  applyToPickupPostController,
);
pickupRouter.get(
  "/:id/applications",
  requireAuth,
  validate({ params: pickupPostIdParamsSchema }),
  listPickupApplicationsController,
);
pickupRouter.patch(
  "/:id/applications/:applicationId",
  requireAuth,
  validate({
    params: pickupApplicationParamsSchema,
    body: reviewPickupApplicationSchema,
  }),
  reviewPickupApplicationController,
);
pickupRouter.post(
  "/:id/applications/:applicationId/cancel",
  requireAuth,
  validate({ params: pickupApplicationParamsSchema }),
  cancelMyPickupApplicationController,
);
