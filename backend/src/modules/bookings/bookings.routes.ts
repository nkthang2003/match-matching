import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  cancelHoldBookingController,
  createHoldBookingController,
  getBookingByIdController,
  listMyBookingsController,
} from "./bookings.controller";
import {
  bookingIdParamsSchema,
  holdBookingSchema,
  listMyBookingsQuerySchema,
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
bookingsRouter.get(
  "/:id",
  validate({ params: bookingIdParamsSchema }),
  getBookingByIdController,
);
bookingsRouter.post(
  "/:id/cancel",
  validate({ params: bookingIdParamsSchema }),
  cancelHoldBookingController,
);
