import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type { HoldBookingInput, ListMyBookingsQuery } from "./bookings.schema";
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

export async function cancelHoldBookingController(req: Request, res: Response) {
  if (!req.user) {
    throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  }
  const { id } = res.locals.validated.params as { id: string };
  const booking = await bookingsService.cancelHoldBooking(id, req.user.id);
  res.status(200).json({ booking });
}
