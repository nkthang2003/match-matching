import type { Request, Response } from "express";
import type { AvailabilityQuery, ListComplexesQuery } from "./complexes.schema";
import * as complexesService from "./complexes.service";

export async function listComplexesController(_req: Request, res: Response) {
  const query = res.locals.validated.query as ListComplexesQuery;
  const result = await complexesService.listComplexes(query);
  res.status(200).json(result);
}

export async function getComplexByIdController(_req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  const complex = await complexesService.getComplexById(id);
  res.status(200).json({ complex });
}

export async function getComplexAvailabilityController(
  _req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const query = res.locals.validated.query as AvailabilityQuery;
  const result = await complexesService.getComplexAvailability(id, query);
  res.status(200).json(result);
}
import type { UpdateComplexApprovalInput } from "./complexes.schema";

export async function updateComplexApprovalController(
  req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const { approvalStatus } = req.body as UpdateComplexApprovalInput;
  const complex = await complexesService.updateComplexApproval(
    id,
    approvalStatus,
  );
  res.status(200).json({ complex });
}
