import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  CreateMatchInput,
  CreateMatchRequestInput,
  ListMatchesQuery,
  SubmitAttendanceInput,
} from "./matches.schema";
import * as matchesService from "./matches.service";

export async function createMatchController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const match = await matchesService.createMatch(
    req.user.id,
    req.body as CreateMatchInput,
  );
  res.status(201).json({ match });
}

export async function listMatchesController(req: Request, res: Response) {
  const query = res.locals.validated.query as ListMatchesQuery;
  const result = await matchesService.listMatches(query, req.user?.id);
  res.status(200).json(result);
}

export async function listMyMatchesController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await matchesService.listMyMatches(req.user.id);
  res.status(200).json({ items });
}

export async function getMatchByIdController(_req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  const match = await matchesService.getMatchById(id);
  res.status(200).json({ match });
}

export async function cancelMatchController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const match = await matchesService.cancelMatch(id, req.user);
  res.status(200).json({ match });
}

export async function createMatchRequestController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const request = await matchesService.createMatchRequest(
    id,
    req.user,
    req.body as CreateMatchRequestInput,
  );
  res.status(201).json({ request });
}

export async function listMatchRequestsController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const items = await matchesService.listMatchRequests(id, req.user);
  res.status(200).json({ items });
}

export async function acceptMatchRequestController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, requestId } = res.locals.validated.params as {
    id: string;
    requestId: string;
  };
  const result = await matchesService.acceptMatchRequest(
    id,
    requestId,
    req.user,
  );
  res.status(200).json(result);
}

export async function rejectMatchRequestController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, requestId } = res.locals.validated.params as {
    id: string;
    requestId: string;
  };
  const request = await matchesService.rejectMatchRequest(
    id,
    requestId,
    req.user,
  );
  res.status(200).json({ request });
}

export async function withdrawMatchRequestController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, requestId } = res.locals.validated.params as {
    id: string;
    requestId: string;
  };
  const request = await matchesService.withdrawMatchRequest(
    id,
    requestId,
    req.user,
  );
  res.status(200).json({ request });
}

export async function submitAttendanceController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const attendance = await matchesService.submitMatchAttendance(
    id,
    req.user.id,
    req.body as SubmitAttendanceInput,
  );
  res.status(200).json({ attendance });
}

export async function getMatchAttendanceController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const result = await matchesService.getMatchAttendance(id, req.user);
  res.status(200).json(result);
}
