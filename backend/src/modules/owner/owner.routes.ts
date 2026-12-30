import { UserRole } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  cancelManualBookingController,
  createManualBookingController,
  createOwnerComplexController,
  createPitchController,
  listOwnerBookingsController,
  listOwnerComplexesController,
  replacePitchLinksController,
  replacePricingRulesController,
  updateOwnerComplexController,
  updatePitchController,
} from "./owner.controller";
import {
  createComplexSchema,
  createManualBookingSchema,
  createPitchSchema,
  listOwnerBookingsQuerySchema,
  ownerBookingIdParamsSchema,
  ownerComplexIdParamsSchema,
  ownerPitchIdParamsSchema,
  replacePitchLinksSchema,
  replacePricingRulesSchema,
  updateComplexSchema,
  updatePitchSchema,
} from "./owner.schema";

export const ownerRouter = Router();

ownerRouter.use(requireAuth, requireRole(UserRole.OWNER, UserRole.ADMIN));

ownerRouter.get("/complexes", listOwnerComplexesController);
ownerRouter.post(
  "/complexes",
  validate({ body: createComplexSchema }),
  createOwnerComplexController,
);
ownerRouter.patch(
  "/complexes/:id",
  validate({ params: ownerComplexIdParamsSchema, body: updateComplexSchema }),
  updateOwnerComplexController,
);
ownerRouter.post(
  "/complexes/:id/pitches",
  validate({ params: ownerComplexIdParamsSchema, body: createPitchSchema }),
  createPitchController,
);
ownerRouter.patch(
  "/pitches/:pitchId",
  validate({ params: ownerPitchIdParamsSchema, body: updatePitchSchema }),
  updatePitchController,
);
ownerRouter.put(
  "/pitches/:pitchId/pricing-rules",
  validate({
    params: ownerPitchIdParamsSchema,
    body: replacePricingRulesSchema,
  }),
  replacePricingRulesController,
);
ownerRouter.put(
  "/pitches/:pitchId/links",
  validate({
    params: ownerPitchIdParamsSchema,
    body: replacePitchLinksSchema,
  }),
  replacePitchLinksController,
);
ownerRouter.get(
  "/bookings",
  validate({ query: listOwnerBookingsQuerySchema }),
  listOwnerBookingsController,
);
ownerRouter.post(
  "/bookings/manual",
  validate({ body: createManualBookingSchema }),
  createManualBookingController,
);
ownerRouter.post(
  "/bookings/:id/cancel",
  validate({ params: ownerBookingIdParamsSchema }),
  cancelManualBookingController,
);
