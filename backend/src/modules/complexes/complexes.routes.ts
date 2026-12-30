import { UserRole } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  getComplexAvailabilityController,
  getComplexByIdController,
  listComplexesController,
  updateComplexApprovalController,
} from "./complexes.controller";
import {
  availabilityQuerySchema,
  complexIdParamsSchema,
  listComplexesQuerySchema,
  updateComplexApprovalSchema,
} from "./complexes.schema";

export const complexesRouter = Router();

complexesRouter.get(
  "/",
  validate({ query: listComplexesQuerySchema }),
  listComplexesController,
);
complexesRouter.get(
  "/:id",
  validate({ params: complexIdParamsSchema }),
  getComplexByIdController,
);
complexesRouter.get(
  "/:id/availability",
  validate({ params: complexIdParamsSchema, query: availabilityQuerySchema }),
  getComplexAvailabilityController,
);
complexesRouter.patch(
  "/:id/approval",
  requireAuth,
  requireRole(UserRole.ADMIN),
  validate({
    params: complexIdParamsSchema,
    body: updateComplexApprovalSchema,
  }),
  updateComplexApprovalController,
);
