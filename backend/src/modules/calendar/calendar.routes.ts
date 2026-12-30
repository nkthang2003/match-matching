import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import {
  deleteReminderController,
  listCalendarEventsController,
  listRemindersController,
  updateReminderController,
  upsertReminderController,
} from "./calendar.controller";
import {
  listCalendarEventsQuerySchema,
  reminderIdParamsSchema,
  updateReminderBodySchema,
  upsertReminderBodySchema,
} from "./calendar.schema";

export const calendarRouter = Router();
calendarRouter.use(requireAuth);
calendarRouter.get(
  "/events",
  validate({ query: listCalendarEventsQuerySchema }),
  listCalendarEventsController,
);
calendarRouter.get("/reminders", listRemindersController);
calendarRouter.put(
  "/reminders",
  validate({ body: upsertReminderBodySchema }),
  upsertReminderController,
);
calendarRouter.patch(
  "/reminders/:id",
  validate({ params: reminderIdParamsSchema, body: updateReminderBodySchema }),
  updateReminderController,
);
calendarRouter.delete(
  "/reminders/:id",
  validate({ params: reminderIdParamsSchema }),
  deleteReminderController,
);
