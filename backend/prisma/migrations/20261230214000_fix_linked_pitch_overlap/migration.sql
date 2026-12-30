ALTER TABLE "booking_slots"
DROP CONSTRAINT IF EXISTS "no_overlapping_active_slots";

-- Khóa cứng ở mức index cho các slot đặt chính
ALTER TABLE "booking_slots"
ADD CONSTRAINT "no_overlapping_primary_slots"
EXCLUDE USING gist (
  "pitch_id" WITH =,
  tstzrange("start_at", "end_at", '[)') WITH &&
)
WHERE (
  "is_linked_block" = false
  AND "status" IN ('HOLD', 'PENDING_CONFIRM', 'CONFIRMED', 'CHECKED_IN', 'BLOCKED')
);

-- Index GiST tăng tốc kiểm tra chồng lấn cho cả slot chính và slot khóa chéo
CREATE INDEX IF NOT EXISTS "idx_booking_slots_active_gist"
ON "booking_slots" USING gist (
  "pitch_id",
  tstzrange("start_at", "end_at", '[)')
)
WHERE ("status" IN ('HOLD', 'PENDING_CONFIRM', 'CONFIRMED', 'CHECKED_IN', 'BLOCKED'));

CREATE OR REPLACE FUNCTION check_booking_slot_overlap()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."status" NOT IN ('HOLD', 'PENDING_CONFIRM', 'CONFIRMED', 'CHECKED_IN', 'BLOCKED') THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW."pitch_id"::text, 0));

  IF EXISTS (
    SELECT 1
    FROM "booking_slots" bs
    WHERE bs."pitch_id" = NEW."pitch_id"
      AND bs."id" <> NEW."id"
      AND bs."status" IN ('HOLD', 'PENDING_CONFIRM', 'CONFIRMED', 'CHECKED_IN', 'BLOCKED')
      AND tstzrange(bs."start_at", bs."end_at", '[)') && tstzrange(NEW."start_at", NEW."end_at", '[)')
      AND (
        NEW."is_linked_block" = false
        OR bs."is_linked_block" = false
      )
  ) THEN
    RAISE EXCEPTION 'conflicting key value violates booking slot overlap rule ("no_overlapping_active_slots")'
      USING ERRCODE = '23P01', CONSTRAINT = 'no_overlapping_active_slots';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_check_booking_slot_overlap" ON "booking_slots";

CREATE TRIGGER "trg_check_booking_slot_overlap"
BEFORE INSERT OR UPDATE OF "pitch_id", "start_at", "end_at", "status", "is_linked_block"
ON "booking_slots"
FOR EACH ROW
EXECUTE FUNCTION check_booking_slot_overlap();
