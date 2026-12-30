import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  ListNotificationsQuery,
  RegisterDeviceTokenInput,
  UnregisterDeviceTokenInput,
} from "./notifications.schema";
import * as notificationsService from "./notifications.service";

export async function listMyNotificationsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const query = res.locals.validated.query as ListNotificationsQuery;
  const result = await notificationsService.listMyNotifications(
    req.user.id,
    query,
  );
  res.status(200).json(result);
}

export async function getUnreadCountController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const result = await notificationsService.getUnreadCount(req.user.id);
  res.status(200).json(result);
}

export async function markNotificationReadController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const notification = await notificationsService.markNotificationRead(
    id,
    req.user.id,
  );
  res.status(200).json({ notification });
}

export async function markAllNotificationsReadController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const result = await notificationsService.markAllNotificationsRead(
    req.user.id,
  );
  res.status(200).json(result);
}

export async function registerDeviceTokenController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const input = res.locals.validated.body as RegisterDeviceTokenInput;
  const result = await notificationsService.registerDeviceToken(req.user.id, input);
  res.status(200).json(result);
}

export async function unregisterDeviceTokenController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const input = res.locals.validated.body as UnregisterDeviceTokenInput;
  await notificationsService.unregisterDeviceToken(req.user.id, input);
  res.status(204).send();
}
