import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  getUnreadCountController,
  listMyNotificationsController,
  markAllNotificationsReadController,
  markNotificationReadController,
  registerDeviceTokenController,
  unregisterDeviceTokenController,
} from "./notifications.controller";
import {
  listNotificationsQuerySchema,
  notificationIdParamsSchema,
  registerDeviceTokenBodySchema,
  unregisterDeviceTokenBodySchema,
} from "./notifications.schema";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get(
  "/",
  validate({ query: listNotificationsQuerySchema }),
  listMyNotificationsController,
);
notificationsRouter.get("/unread-count", getUnreadCountController);
notificationsRouter.post(
  "/device-tokens",
  validate({ body: registerDeviceTokenBodySchema }),
  registerDeviceTokenController,
);
notificationsRouter.delete(
  "/device-tokens",
  validate({ body: unregisterDeviceTokenBodySchema }),
  unregisterDeviceTokenController,
);
notificationsRouter.patch("/read-all", markAllNotificationsReadController);
notificationsRouter.patch(
  "/:id/read",
  validate({ params: notificationIdParamsSchema }),
  markNotificationReadController,
);
