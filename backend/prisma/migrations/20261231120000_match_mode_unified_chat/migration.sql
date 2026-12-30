-- Redesign match type/status and consolidate each match to one stable chat room.
-- booking_id and host_team_id intentionally remain nullable for legacy rows;
-- the API enforces both fields for every new match.

-- Replace MatchType with the orthogonal MatchMode enum and rename the column.
CREATE TYPE "MatchMode" AS ENUM ('VERSUS_TEAM', 'INTERNAL');
ALTER TABLE "matches" RENAME COLUMN "match_type" TO "mode";
ALTER TABLE "matches"
  ALTER COLUMN "mode" TYPE "MatchMode"
  USING (
    CASE "mode"::text
      WHEN 'FRIENDLY' THEN 'VERSUS_TEAM'
      WHEN 'BOTH' THEN 'VERSUS_TEAM'
      WHEN 'PICKUP' THEN 'INTERNAL'
    END
  )::"MatchMode";
DROP TYPE "MatchType";

-- Replace OPEN/MATCHED while retaining all terminal status values.
ALTER TABLE "matches" ALTER COLUMN "status" DROP DEFAULT;
CREATE TYPE "MatchStatus_new" AS ENUM (
  'LOOKING_FOR_OPPONENT',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);
ALTER TABLE "matches"
  ALTER COLUMN "status" TYPE "MatchStatus_new"
  USING (
    CASE "status"::text
      WHEN 'OPEN' THEN 'LOOKING_FOR_OPPONENT'
      WHEN 'MATCHED' THEN 'SCHEDULED'
      ELSE "status"::text
    END
  )::"MatchStatus_new";
DROP TYPE "MatchStatus";
ALTER TYPE "MatchStatus_new" RENAME TO "MatchStatus";
ALTER TABLE "matches"
  ALTER COLUMN "status" SET DEFAULT 'LOOKING_FOR_OPPONENT';

-- Choose the oldest room per match (UUID breaks timestamp ties) as canonical.
CREATE TEMP TABLE "_chat_room_merge" ON COMMIT DROP AS
SELECT
  "id" AS "old_id",
  FIRST_VALUE("id") OVER (
    PARTITION BY "match_id" ORDER BY "created_at" ASC, "id" ASC
  ) AS "canonical_id",
  ROW_NUMBER() OVER (
    PARTITION BY "match_id" ORDER BY "created_at" ASC, "id" ASC
  ) AS "room_rank"
FROM "chat_rooms";

-- Preserve every message by moving it into the canonical room.
UPDATE "chat_messages" AS message
SET "room_id" = merge."canonical_id"
FROM "_chat_room_merge" AS merge
WHERE message."room_id" = merge."old_id"
  AND merge."old_id" <> merge."canonical_id";

-- Rewrite top-level historical room references where present.
UPDATE "notifications" AS notification
SET "data" = jsonb_set(
  notification."data",
  '{chatRoomId}',
  to_jsonb(merge."canonical_id"::text),
  false
)
FROM "_chat_room_merge" AS merge
WHERE notification."data" IS NOT NULL
  AND notification."data"->>'chatRoomId' = merge."old_id"::text
  AND merge."old_id" <> merge."canonical_id";

UPDATE "notifications" AS notification
SET "data" = jsonb_set(
  notification."data",
  '{roomId}',
  to_jsonb(merge."canonical_id"::text),
  false
)
FROM "_chat_room_merge" AS merge
WHERE notification."data" IS NOT NULL
  AND notification."data"->>'roomId' = merge."old_id"::text
  AND merge."old_id" <> merge."canonical_id";

DELETE FROM "chat_rooms" AS room
USING "_chat_room_merge" AS merge
WHERE room."id" = merge."old_id"
  AND merge."room_rank" > 1;

-- Backfill a stable room for matches that previously had none.
INSERT INTO "chat_rooms" ("id", "match_id", "type", "created_at")
SELECT
  md5(match_record."id"::text || ':unified-chat-room')::uuid,
  match_record."id",
  'FRIENDLY'::"ChatRoomType",
  match_record."created_at"
FROM "matches" AS match_record
WHERE NOT EXISTS (
  SELECT 1 FROM "chat_rooms" AS room WHERE room."match_id" = match_record."id"
);

DROP INDEX "chat_rooms_match_id_type_key";
ALTER TABLE "chat_rooms" DROP COLUMN "type";
DROP TYPE "ChatRoomType";
CREATE UNIQUE INDEX "chat_rooms_match_id_key" ON "chat_rooms"("match_id");
