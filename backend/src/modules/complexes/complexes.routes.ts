import { Router } from "express";
import { validate } from "../../middlewares/validate.middleware";
import {
  getComplexAvailabilityController,
  getComplexByIdController,
  listComplexesController,
} from "./complexes.controller";
import {
  availabilityQuerySchema,
  complexIdParamsSchema,
  listComplexesQuerySchema,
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
