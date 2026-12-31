import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  CollectPaymentInput,
  CreateComplexInput,
  CreateManualBookingInput,
  CreatePitchInput,
  ListOwnerBookingsQuery,
  OwnerRevenueQuery,
  ReplacePitchLinksInput,
  ReplacePricingRulesInput,
  UpdateComplexInput,
  UpdatePitchInput,
} from "./owner.schema";
import * as ownerService from "./owner.service";

export async function listOwnerComplexesController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await ownerService.listOwnerComplexes(req.user);
  res.status(200).json({ items });
}

export async function createOwnerComplexController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const complex = await ownerService.createOwnerComplex(
    req.user.id,
    req.body as CreateComplexInput,
  );
  res.status(201).json({ complex });
}

export async function updateOwnerComplexController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const complex = await ownerService.updateOwnerComplex(
    id,
    req.user,
    req.body as UpdateComplexInput,
  );
  res.status(200).json({ complex });
}

export async function createPitchController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const pitch = await ownerService.createPitch(
    id,
    req.user,
    req.body as CreatePitchInput,
  );
  res.status(201).json({ pitch });
}

export async function updatePitchController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const pitch = await ownerService.updatePitch(
    pitchId,
    req.user,
    req.body as UpdatePitchInput,
  );
  res.status(200).json({ pitch });
}

export async function replacePricingRulesController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const rules = await ownerService.replacePricingRules(
    pitchId,
    req.user,
    req.body as ReplacePricingRulesInput,
  );
  res.status(200).json({ rules });
}

export async function replacePitchLinksController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const pitch = await ownerService.replacePitchLinks(
    pitchId,
    req.user,
    req.body as ReplacePitchLinksInput,
  );
  res.status(200).json({ pitch });
}

export async function listOwnerBookingsController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const query = res.locals.validated.query as ListOwnerBookingsQuery;
  const result = await ownerService.listOwnerBookings(req.user, query);
  res.status(200).json(result);
}

export async function createManualBookingController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const booking = await ownerService.createManualBooking(
    req.user,
    req.body as CreateManualBookingInput,
  );
  res.status(201).json({ booking });
}

export async function cancelManualBookingController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const booking = await ownerService.cancelManualBooking(id, req.user);
  res.status(200).json({ booking });
}

export async function collectRemainingPaymentController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const result = await ownerService.collectRemainingPayment(
    id,
    req.user,
    req.body as CollectPaymentInput,
  );
  res.status(201).json(result);
}

export async function getOwnerRevenueController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const query = res.locals.validated.query as OwnerRevenueQuery;
  const report = await ownerService.getOwnerRevenueReport(req.user, query);
  res.status(200).json(report);
}
