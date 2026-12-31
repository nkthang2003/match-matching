import { UserRole } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  createAdminComplexController,
  createAdminPitchController,
  createAdminUserController,
  deleteAdminComplexController,
  deleteAdminPitchController,
  deleteAdminUserController,
  getAdminOverviewController,
  listAdminBookingsController,
  listAdminComplexesController,
  listAdminMatchesController,
  listAdminUsersController,
  replaceAdminPitchLinksController,
  replaceAdminPricingRulesController,
  updateAdminComplexApprovalController,
  updateAdminComplexController,
  updateAdminBookingRefundController,
  updateAdminMatchStatusController,
  updateAdminPitchController,
  updateAdminUserController,
} from "./admin.controller";
import {
  adminCreateComplexSchema,
  adminCreatePitchSchema,
  adminCreateUserSchema,
  adminIdParamsSchema,
  adminListBookingsQuerySchema,
  adminListComplexesQuerySchema,
  adminListMatchesQuerySchema,
  adminListUsersQuerySchema,
  adminPitchIdParamsSchema,
  adminReplacePitchLinksSchema,
  adminReplacePricingRulesSchema,
  adminUpdateBookingRefundSchema,
  adminUpdateComplexApprovalSchema,
  adminUpdateComplexSchema,
  adminUpdateMatchStatusSchema,
  adminUpdatePitchSchema,
  adminUpdateUserSchema,
} from "./admin.schema";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole(UserRole.ADMIN));

adminRouter.get("/overview", getAdminOverviewController);

adminRouter.get(
  "/complexes",
  validate({ query: adminListComplexesQuerySchema }),
  listAdminComplexesController,
);
adminRouter.post(
  "/complexes",
  validate({ body: adminCreateComplexSchema }),
  createAdminComplexController,
);
adminRouter.post(
  "/complexes/:id/pitches",
  validate({ params: adminIdParamsSchema, body: adminCreatePitchSchema }),
  createAdminPitchController,
);
adminRouter.patch(
  "/complexes/:id/approval",
  validate({
    params: adminIdParamsSchema,
    body: adminUpdateComplexApprovalSchema,
  }),
  updateAdminComplexApprovalController,
);
adminRouter.patch(
  "/complexes/:id",
  validate({ params: adminIdParamsSchema, body: adminUpdateComplexSchema }),
  updateAdminComplexController,
);
adminRouter.delete(
  "/complexes/:id",
  validate({ params: adminIdParamsSchema }),
  deleteAdminComplexController,
);
adminRouter.patch(
  "/pitches/:pitchId",
  validate({ params: adminPitchIdParamsSchema, body: adminUpdatePitchSchema }),
  updateAdminPitchController,
);
adminRouter.put(
  "/pitches/:pitchId/links",
  validate({
    params: adminPitchIdParamsSchema,
    body: adminReplacePitchLinksSchema,
  }),
  replaceAdminPitchLinksController,
);
adminRouter.put(
  "/pitches/:pitchId/pricing-rules",
  validate({
    params: adminPitchIdParamsSchema,
    body: adminReplacePricingRulesSchema,
  }),
  replaceAdminPricingRulesController,
);
adminRouter.delete(
  "/pitches/:pitchId",
  validate({ params: adminPitchIdParamsSchema }),
  deleteAdminPitchController,
);

adminRouter.get(
  "/users",
  validate({ query: adminListUsersQuerySchema }),
  listAdminUsersController,
);
adminRouter.post(
  "/users",
  validate({ body: adminCreateUserSchema }),
  createAdminUserController,
);
adminRouter.patch(
  "/users/:id",
  validate({ params: adminIdParamsSchema, body: adminUpdateUserSchema }),
  updateAdminUserController,
);
adminRouter.delete(
  "/users/:id",
  validate({ params: adminIdParamsSchema }),
  deleteAdminUserController,
);

adminRouter.get(
  "/matches",
  validate({ query: adminListMatchesQuerySchema }),
  listAdminMatchesController,
);
adminRouter.patch(
  "/matches/:id/status",
  validate({ params: adminIdParamsSchema, body: adminUpdateMatchStatusSchema }),
  updateAdminMatchStatusController,
);

adminRouter.get(
  "/bookings",
  validate({ query: adminListBookingsQuerySchema }),
  listAdminBookingsController,
);
adminRouter.patch(
  "/bookings/:id/refund",
  validate({ params: adminIdParamsSchema, body: adminUpdateBookingRefundSchema }),
  updateAdminBookingRefundController,
);
