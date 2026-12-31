import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  CancelBookingInput,
  CheckInBookingInput,
  HoldBookingInput,
  ListMyBookingsQuery,
  MockConfirmPaymentInput,
  PayBookingInput,
  PayRemainingInput,
} from "./bookings.schema";
import * as bookingsService from "./bookings.service";

export async function createHoldBookingController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const result = await bookingsService.createHoldBooking(
    req.user.id,
    req.body as HoldBookingInput,
  );
  res.status(201).json(result);
}

export async function listMyBookingsController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const query = res.locals.validated.query as ListMyBookingsQuery;
  const result = await bookingsService.listMyBookings(req.user.id, query);
  res.status(200).json(result);
}

export async function getBookingByIdController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const booking = await bookingsService.getBookingById(id, req.user);
  res.status(200).json({ booking });
}

export async function getBookingCheckInQrController(
  req: Request,
  res: Response,
) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const checkInQr = await bookingsService.getBookingCheckInQr(id, req.user);
  res.status(200).json({ checkInQr });
}

export async function cancelHoldBookingController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const body = req.body as CancelBookingInput;
  const booking = await bookingsService.cancelHoldBooking(
    id,
    req.user.id,
    body?.reason,
  );
  res.status(200).json({ booking });
}

export async function payBookingController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const result = await bookingsService.initiateBookingPayment(
    id,
    req.user.id,
    req.body as PayBookingInput,
  );
  res.status(result.reused ? 200 : 201).json(result);
}

export async function payRemainingBookingController(
  req: Request,
  res: Response,
) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const result = await bookingsService.initiateRemainingPayment(
    id,
    req.user.id,
    req.body as PayRemainingInput,
  );
  res.status(result.reused ? 200 : 201).json(result);
}

export async function mockConfirmPaymentController(
  req: Request,
  res: Response,
) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { paymentId } = res.locals.validated.params as { paymentId: string };
  const result = await bookingsService.confirmMockPayment(
    paymentId,
    req.user,
    req.body as MockConfirmPaymentInput,
  );
  res.status(200).json(result);
}

export async function checkInBookingController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const booking = await bookingsService.checkInBooking(
    req.user,
    req.body as CheckInBookingInput,
  );
  res.status(200).json({ booking });
}
