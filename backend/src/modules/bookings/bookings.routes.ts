import { UserRole } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  cancelHoldBookingController,
  checkInBookingController,
  createHoldBookingController,
  getBookingByIdController,
  listMyBookingsController,
  mockConfirmPaymentController,
  payBookingController,
} from "./bookings.controller";
import {
  bookingIdParamsSchema,
  checkInBookingSchema,
  holdBookingSchema,
  listMyBookingsQuerySchema,
  mockConfirmPaymentSchema,
  payBookingSchema,
  paymentIdParamsSchema,
} from "./bookings.schema";

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

bookingsRouter.get(
  "/me",
  validate({ query: listMyBookingsQuerySchema }),
  listMyBookingsController,
);
bookingsRouter.post(
  "/hold",
  validate({ body: holdBookingSchema }),
  createHoldBookingController,
);
bookingsRouter.post(
  "/check-in",
  requireRole(UserRole.OWNER, UserRole.ADMIN),
  validate({ body: checkInBookingSchema }),
  checkInBookingController,
);
bookingsRouter.post(
  "/payments/:paymentId/mock-confirm",
  validate({ params: paymentIdParamsSchema, body: mockConfirmPaymentSchema }),
  mockConfirmPaymentController,
);
bookingsRouter.get(
  "/:id",
  validate({ params: bookingIdParamsSchema }),
  getBookingByIdController,
);
bookingsRouter.post(
  "/:id/pay",
  validate({ params: bookingIdParamsSchema, body: payBookingSchema }),
  payBookingController,
);
bookingsRouter.post(
  "/:id/cancel",
  validate({ params: bookingIdParamsSchema }),
  cancelHoldBookingController,
);
