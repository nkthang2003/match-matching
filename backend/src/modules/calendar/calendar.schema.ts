import { z } from "zod";

const eventTypeSchema = z.enum(["BOOKING", "MATCH", "PICKUP"]);
const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const listCalendarEventsQuerySchema = z
  .object({
    from: isoDateTimeSchema.transform((value) => new Date(value)),
    to: isoDateTimeSchema.transform((value) => new Date(value)),
  })
  .refine((value) => value.from < value.to, {
    message: "to phải sau from",
    path: ["to"],
  })
  .refine(
    (value) => value.to.getTime() - value.from.getTime() <= 366 * 24 * 60 * 60 * 1000,
    { message: "Khoảng thời gian không được vượt quá 366 ngày", path: ["to"] },
  );

export const upsertReminderBodySchema = z.object({
  eventType: eventTypeSchema,
  eventId: z.uuid("eventId không hợp lệ"),
  minutesBefore: z.union([z.literal(1440), z.literal(120), z.literal(30)]),
  isEnabled: z.boolean().default(true),
});

export const reminderIdParamsSchema = z.object({
  id: z.uuid("ID nhắc lịch không hợp lệ"),
});

export const updateReminderBodySchema = z.object({
  isEnabled: z.boolean(),
});

export type ListCalendarEventsQuery = z.infer<typeof listCalendarEventsQuerySchema>;
export type UpsertReminderInput = z.infer<typeof upsertReminderBodySchema>;
export type UpdateReminderInput = z.infer<typeof updateReminderBodySchema>;
