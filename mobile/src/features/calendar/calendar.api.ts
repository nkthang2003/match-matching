import { api } from "@/services/api";
import type {
  CalendarEvent,
  CalendarEventType,
  CalendarReminder,
  ReminderMinutesBefore,
} from "@/types/api";

export async function listCalendarEventsApi(params: {
  from: string;
  to: string;
}): Promise<CalendarEvent[]> {
  const { data } = await api.get<{ events: CalendarEvent[] }>("/calendar/events", {
    params,
  });
  return data.events;
}

export async function listCalendarRemindersApi(): Promise<CalendarReminder[]> {
  const { data } = await api.get<{ reminders: CalendarReminder[] }>(
    "/calendar/reminders",
  );
  return data.reminders;
}

export async function upsertCalendarReminderApi(payload: {
  eventType: CalendarEventType;
  eventId: string;
  minutesBefore: ReminderMinutesBefore;
  isEnabled: boolean;
}): Promise<{ reminder: CalendarReminder; event: CalendarEvent }> {
  const { data } = await api.put<{
    reminder: CalendarReminder;
    event: CalendarEvent;
  }>("/calendar/reminders", payload);
  return data;
}

export async function updateCalendarReminderApi(
  id: string,
  isEnabled: boolean,
): Promise<CalendarReminder> {
  const { data } = await api.patch<{ reminder: CalendarReminder }>(
    `/calendar/reminders/${id}`,
    { isEnabled },
  );
  return data.reminder;
}

export async function deleteCalendarReminderApi(id: string): Promise<void> {
  await api.delete(`/calendar/reminders/${id}`);
}
