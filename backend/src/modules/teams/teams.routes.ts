import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  addTeamMemberController,
  createTeamController,
  getTeamByIdController,
  listMyTeamsController,
  listTeamsController,
  removeTeamMemberController,
  updateTeamController,
} from "./teams.controller";
import {
  addTeamMemberSchema,
  createTeamSchema,
  listTeamsQuerySchema,
  teamIdParamsSchema,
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
