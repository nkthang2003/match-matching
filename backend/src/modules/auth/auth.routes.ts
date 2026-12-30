import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  loginController,
  logoutController,
  meController,
  refreshController,
  registerController,
  updateProfileController,
} from "./auth.controller";
import {
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  updateProfileSchema,
} from "./auth.schema";

export const authRouter = Router();

authRouter.post(
  "/register",
  validate({ body: registerSchema }),
  registerController,
);
authRouter.post("/login", validate({ body: loginSchema }), loginController);
authRouter.post(
  "/refresh",
  validate({ body: refreshTokenSchema }),
  refreshController,
);
authRouter.post("/logout", validate({ body: logoutSchema }), logoutController);
authRouter.get("/me", requireAuth, meController);
authRouter.patch(
  "/me",
  requireAuth,
  validate({ body: updateProfileSchema }),
  updateProfileController,
);
