import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  acceptMatchRequestController,
  cancelMatchController,
  createMatchController,
  createMatchRequestController,
  getMatchAttendanceController,
  getMatchByIdController,
  listMatchesController,
  listMatchRequestsController,
  listMyMatchesController,
  rejectMatchRequestController,
  submitAttendanceController,
  withdrawMatchRequestController,
} from "./matches.controller";
import {
  createMatchRequestSchema,
  createMatchSchema,
  listMatchesQuerySchema,
  matchIdParamsSchema,
  matchRequestParamsSchema,
  submitAttendanceSchema,
} from "./matches.schema";

export const matchesRouter = Router();

matchesRouter.get(
  "/",
  optionalAuth,
  validate({ query: listMatchesQuerySchema }),
  listMatchesController,
);
matchesRouter.get("/me", requireAuth, listMyMatchesController);
matchesRouter.post(
  "/",
  requireAuth,
  validate({ body: createMatchSchema }),
  createMatchController,
);
matchesRouter.get(
  "/:id",
  validate({ params: matchIdParamsSchema }),
  getMatchByIdController,
);
matchesRouter.post(
  "/:id/cancel",
  requireAuth,
  validate({ params: matchIdParamsSchema }),
  cancelMatchController,
);
matchesRouter.get(
  "/:id/requests",
  requireAuth,
  validate({ params: matchIdParamsSchema }),
  listMatchRequestsController,
);
matchesRouter.post(
  "/:id/requests",
  requireAuth,
  validate({ params: matchIdParamsSchema, body: createMatchRequestSchema }),
  createMatchRequestController,
);
matchesRouter.post(
  "/:id/requests/:requestId/accept",
  requireAuth,
  validate({ params: matchRequestParamsSchema }),
  acceptMatchRequestController,
);
matchesRouter.post(
  "/:id/requests/:requestId/reject",
  requireAuth,
  validate({ params: matchRequestParamsSchema }),
  rejectMatchRequestController,
);
matchesRouter.post(
  "/:id/requests/:requestId/withdraw",
  requireAuth,
  validate({ params: matchRequestParamsSchema }),
  withdrawMatchRequestController,
);
matchesRouter.put(
  "/:id/attendance",
  requireAuth,
  validate({ params: matchIdParamsSchema, body: submitAttendanceSchema }),
  submitAttendanceController,
);
matchesRouter.get(
  "/:id/attendance",
  requireAuth,
  validate({ params: matchIdParamsSchema }),
  getMatchAttendanceController,
);
