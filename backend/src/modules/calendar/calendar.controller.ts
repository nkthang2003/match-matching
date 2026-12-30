import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  ListCalendarEventsQuery,
  UpdateReminderInput,
  UpsertReminderInput,
} from "./calendar.schema";
import * as calendarService from "./calendar.service";

function authenticatedUserId(req: Request) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  return req.user.id;
}

export async function listCalendarEventsController(req: Request, res: Response) {
  const query = res.locals.validated.query as ListCalendarEventsQuery;
  const result = await calendarService.listCalendarEvents(authenticatedUserId(req), query);
  res.status(200).json(result);
}

export async function listRemindersController(req: Request, res: Response) {
  const result = await calendarService.listReminders(authenticatedUserId(req));
  res.status(200).json(result);
}

export async function upsertReminderController(req: Request, res: Response) {
  const input = res.locals.validated.body as UpsertReminderInput;
  const result = await calendarService.upsertReminder(authenticatedUserId(req), input);
  res.status(200).json(result);
}

export async function updateReminderController(req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  const input = res.locals.validated.body as UpdateReminderInput;
  const reminder = await calendarService.updateReminder(
    id,
    authenticatedUserId(req),
    input,
  );
  res.status(200).json({ reminder });
}

export async function deleteReminderController(req: Request, res: Response) {
  const { id } = res.locals.validated.params as { id: string };
  await calendarService.deleteReminder(id, authenticatedUserId(req));
  res.status(204).send();
}
