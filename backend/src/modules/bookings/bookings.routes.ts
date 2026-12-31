import { UserRole } from "@prisma/client";
import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  cancelHoldBookingController,
  checkInBookingController,
  createHoldBookingController,
  getBookingByIdController,
  getBookingCheckInQrController,
  listMyBookingsController,
  mockConfirmPaymentController,
  payBookingController,
  payRemainingBookingController,
} from "./bookings.controller";
import {
  bookingIdParamsSchema,
  cancelBookingSchema,
  checkInBookingSchema,
  holdBookingSchema,
  listMyBookingsQuerySchema,
  mockConfirmPaymentSchema,
  payBookingSchema,
  payRemainingSchema,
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
  "/:id/check-in-qr",
  validate({ params: bookingIdParamsSchema }),
  getBookingCheckInQrController,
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
  "/:id/pay-remaining",
  validate({ params: bookingIdParamsSchema, body: payRemainingSchema }),
  payRemainingBookingController,
);
bookingsRouter.post(
  "/:id/cancel",
  validate({ params: bookingIdParamsSchema, body: cancelBookingSchema }),
  cancelHoldBookingController,
);
