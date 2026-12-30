import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  addTeamMemberController,
  cancelTeamInvitationController,
  createTeamController,
  getTeamByIdController,
  inviteTeamMemberController,
  listMyTeamInvitationsController,
  listMyTeamsController,
  listTeamInvitationsController,
  listTeamsController,
  removeTeamMemberController,
  respondTeamInvitationController,
  updateTeamController,
} from "./teams.controller";
import {
  addTeamMemberSchema,
  createTeamSchema,
  listTeamsQuerySchema,
  respondTeamInvitationSchema,
  teamAndInvitationParamsSchema,
  teamIdParamsSchema,
  teamInvitationParamsSchema,
  teamMemberParamsSchema,
  updateTeamSchema,
} from "./teams.schema";

export const teamsRouter = Router();

teamsRouter.get(
  "/",
  validate({ query: listTeamsQuerySchema }),
  listTeamsController,
);
teamsRouter.get("/me", requireAuth, listMyTeamsController);
teamsRouter.get(
  "/invitations/me",
  requireAuth,
  listMyTeamInvitationsController,
);
teamsRouter.post(
  "/invitations/:invitationId/respond",
  requireAuth,
  validate({
    params: teamInvitationParamsSchema,
    body: respondTeamInvitationSchema,
  }),
  respondTeamInvitationController,
);
teamsRouter.post(
  "/",
  requireAuth,
  validate({ body: createTeamSchema }),
  createTeamController,
);
teamsRouter.get(
  "/:id",
  validate({ params: teamIdParamsSchema }),
  getTeamByIdController,
);
teamsRouter.patch(
  "/:id",
  requireAuth,
  validate({ params: teamIdParamsSchema, body: updateTeamSchema }),
  updateTeamController,
);
teamsRouter.get(
  "/:id/invitations",
  requireAuth,
  validate({ params: teamIdParamsSchema }),
  listTeamInvitationsController,
);
teamsRouter.post(
  "/:id/invitations",
  requireAuth,
  validate({ params: teamIdParamsSchema, body: addTeamMemberSchema }),
  inviteTeamMemberController,
);
teamsRouter.delete(
  "/:id/invitations/:invitationId",
  requireAuth,
  validate({ params: teamAndInvitationParamsSchema }),
  cancelTeamInvitationController,
);
teamsRouter.post(
  "/:id/members",
  requireAuth,
  validate({ params: teamIdParamsSchema, body: addTeamMemberSchema }),
  addTeamMemberController,
);
teamsRouter.delete(
  "/:id/members/:userId",
  requireAuth,
  validate({ params: teamMemberParamsSchema }),
  removeTeamMemberController,
);
