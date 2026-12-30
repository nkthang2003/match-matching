-- CreateEnum
CREATE TYPE "CalendarEventType" AS ENUM ('BOOKING', 'MATCH', 'PICKUP');

-- AlterTable
ALTER TABLE "pitch_complexes" ALTER COLUMN "city" SET DEFAULT 'TP. Há»“ ChÃ­ Minh';

-- CreateTable
CREATE TABLE "calendar_reminders" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "event_type" "CalendarEventType" NOT NULL,
    "event_id" UUID NOT NULL,
    "minutes_before" INTEGER NOT NULL,
    "scheduled_for" TIMESTAMPTZ(6) NOT NULL,
    "remind_at" TIMESTAMPTZ(6) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sent_at" TIMESTAMPTZ(6),
    "claimed_at" TIMESTAMPTZ(6),
    "claim_token" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "calendar_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calendar_reminders_is_enabled_sent_at_remind_at_idx" ON "calendar_reminders"("is_enabled", "sent_at", "remind_at");

-- CreateIndex
CREATE INDEX "calendar_reminders_user_id_scheduled_for_idx" ON "calendar_reminders"("user_id", "scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_reminders_user_id_event_type_event_id_minutes_befo_key" ON "calendar_reminders"("user_id", "event_type", "event_id", "minutes_before");

-- AddForeignKey
ALTER TABLE "calendar_reminders" ADD CONSTRAINT "calendar_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
