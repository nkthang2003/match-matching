import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  getUnreadCountController,
  listMyNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
} from "./notifications.controller";
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
} from "./notifications.schema";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  validate({ query: listNotificationsQuerySchema }),
  listMyNotificationsController,
);
notificationsRouter.get("/unread-count", getUnreadCountController);
notificationsRouter.patch("/read-all", markAllNotificationsReadController);
notificationsRouter.patch(
  "/:id/read",
  validate({ params: notificationIdParamsSchema }),
  markNotificationReadController,
);
