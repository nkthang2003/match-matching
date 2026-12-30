import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  AddTeamMemberInput,
  CreateTeamInput,
  ListTeamsQuery,
  UpdateTeamInput,
} from "./teams.schema";
import * as teamsService from "./teams.service";

export async function createTeamController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const team = await teamsService.createTeam(
    req.user.id,
    req.body as CreateTeamInput,
  );
  res.status(201).json({ team });
}

export async function listTeamsController(_req: Request, res: Response) {
  const query = res.locals.validated.query as ListTeamsQuery;
  const result = await teamsService.listTeams(query);
  res.status(200).json(result);
}

export async function listMyTeamsController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await teamsService.listMyTeams(req.user.id);
  res.status(200).json({ items });
}

export async function getTeamByIdController(_req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  const team = await teamsService.getTeamById(id);
  res.status(200).json({ team });
}

export async function updateTeamController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const team = await teamsService.updateTeam(
    id,
    req.user,
    req.body as UpdateTeamInput,
  );
  res.status(200).json({ team });
}

export async function addTeamMemberController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const member = await teamsService.addTeamMember(
    id,
    req.user,
    req.body as AddTeamMemberInput,
  );
  res.status(201).json({ member });
}

export async function removeTeamMemberController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, userId } = res.locals.validated.params as {
    id: string;
    userId: string;
  };
  const result = await teamsService.removeTeamMember(id, userId, req.user);
  res.status(200).json(result);
}

export async function inviteTeamMemberController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const invitation = await teamsService.inviteTeamMember(
    id,
    req.user,
    req.body as AddTeamMemberInput,
  );
  res.status(201).json({ invitation });
}

export async function listMyTeamInvitationsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await teamsService.listMyTeamInvitations(req.user.id);
  res.status(200).json({ items });
}

export async function listTeamInvitationsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const items = await teamsService.listTeamInvitations(id, req.user);
  res.status(200).json({ items });
}

export async function respondTeamInvitationController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { invitationId } = res.locals.validated.params as {
    invitationId: string;
  };
  const { action } = req.body as { action: "ACCEPT" | "REJECT" };
  const invitation = await teamsService.respondTeamInvitation(
    invitationId,
    req.user,
    action,
  );
  res.status(200).json({ invitation });
}

export async function cancelTeamInvitationController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, invitationId } = res.locals.validated.params as {
    id: string;
    invitationId: string;
  };
  const invitation = await teamsService.cancelTeamInvitation(
    id,
    invitationId,
    req.user,
  );
  res.status(200).json({ invitation });
}
