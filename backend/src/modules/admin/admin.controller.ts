import type { MatchStatus } from "@prisma/client";
import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  AdminCreateComplexInput,
  AdminCreatePitchInput,
  AdminCreateUserInput,
  AdminListBookingsQuery,
  AdminListComplexesQuery,
  AdminListMatchesQuery,
  AdminListUsersQuery,
  AdminReplacePricingRulesInput,
  AdminUpdateBookingRefundInput,
  AdminUpdateComplexInput,
  AdminUpdatePitchInput,
  AdminUpdateUserInput,
} from "./admin.schema";
import * as adminService from "./admin.service";

export async function getAdminOverviewController(_req: Request, res: Response) {
  const data = await adminService.getAdminOverview();
  res.status(200).json(data);
}

export async function listAdminComplexesController(
  _req: Request,
  res: Response,
) {
  const query = res.locals.validated.query as AdminListComplexesQuery;
  const data = await adminService.listAdminComplexes(query);
  res.status(200).json(data);
}

export async function updateAdminComplexApprovalController(
  _req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const { approvalStatus } = res.locals.validated.body as {
    approvalStatus: "APPROVED" | "PENDING" | "REJECTED";
  };
  const complex = await adminService.updateAdminComplexApproval(
    id,
    approvalStatus,
  );
  res.status(200).json({ complex });
}

export async function updateAdminComplexController(
  req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const complex = await adminService.updateAdminComplex(
    id,
    req.body as AdminUpdateComplexInput,
  );
  res.status(200).json({ complex });
}

export async function deleteAdminComplexController(
  _req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const deleted = await adminService.deleteAdminComplex(id);
  res.status(200).json({ deleted });
}

export async function createAdminComplexController(
  req: Request,
  res: Response,
) {
  const complex = await adminService.createAdminComplex(
    req.body as AdminCreateComplexInput,
  );
  res.status(201).json({ complex });
}

export async function createAdminPitchController(req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  const pitch = await adminService.createAdminPitch(
    id,
    req.body as AdminCreatePitchInput,
  );
  res.status(201).json({ pitch });
}

export async function updateAdminPitchController(req: Request, res: Response) {
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const pitch = await adminService.updateAdminPitch(
    pitchId,
    req.body as AdminUpdatePitchInput,
  );
  res.status(200).json({ pitch });
}

export async function replaceAdminPitchLinksController(
  req: Request,
  res: Response,
) {
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const { childPitchIds } = req.body as { childPitchIds: string[] };
  const pitch = await adminService.replaceAdminPitchLinks(
    pitchId,
    childPitchIds,
  );
  res.status(200).json({ pitch });
}

export async function replaceAdminPricingRulesController(
  req: Request,
  res: Response,
) {
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const rules = await adminService.replaceAdminPricingRules(
    pitchId,
    req.body as AdminReplacePricingRulesInput,
  );
  res.status(200).json({ rules });
}

export async function deleteAdminPitchController(_req: Request, res: Response) {
  const { pitchId } = res.locals.validated.params as { pitchId: string };
  const deleted = await adminService.deleteAdminPitch(pitchId);
  res.status(200).json({ deleted });
}

export async function listAdminUsersController(_req: Request, res: Response) {
  const query = res.locals.validated.query as AdminListUsersQuery;
  const data = await adminService.listAdminUsers(query);
  res.status(200).json(data);
}

export async function createAdminUserController(req: Request, res: Response) {
  const user = await adminService.createAdminUser(
    req.body as AdminCreateUserInput,
  );
  res.status(201).json({ user });
}

export async function updateAdminUserController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const user = await adminService.updateAdminUser(
    id,
    req.user.id,
    req.body as AdminUpdateUserInput,
  );
  res.status(200).json({ user });
}

export async function deleteAdminUserController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const deleted = await adminService.deleteAdminUser(id, req.user.id);
  res.status(200).json({ deleted });
}

export async function listAdminMatchesController(_req: Request, res: Response) {
  const query = res.locals.validated.query as AdminListMatchesQuery;
  const data = await adminService.listAdminMatches(query);
  res.status(200).json(data);
}

export async function updateAdminMatchStatusController(
  req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const { status } = req.body as { status: MatchStatus };
  const match = await adminService.updateAdminMatchStatus(id, status);
  res.status(200).json({ match });
}

export async function listAdminBookingsController(
  _req: Request,
  res: Response,
) {
  const query = res.locals.validated.query as AdminListBookingsQuery;
  const data = await adminService.listAdminBookings(query);
  res.status(200).json(data);
}

export async function updateAdminBookingRefundController(
  req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const booking = await adminService.updateAdminBookingRefund(
    id,
    req.body as AdminUpdateBookingRefundInput,
  );
  res.status(200).json({ booking });
}
