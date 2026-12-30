ALTER TABLE "calendar_reminders"
ADD CONSTRAINT "calendar_reminders_minutes_before_check"
CHECK ("minutes_before" IN (30, 120, 1440));
