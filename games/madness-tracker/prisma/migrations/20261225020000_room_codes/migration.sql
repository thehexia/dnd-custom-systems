-- Legacy rooms have no room code or recoverable DM password.
BEGIN;
DELETE FROM "Effect";
DELETE FROM "Character";
DELETE FROM "Room";

ALTER TABLE "Room"
  DROP COLUMN "dmDigest",
  ADD COLUMN "code" TEXT NOT NULL,
  ADD COLUMN "dmName" TEXT NOT NULL,
  ADD COLUMN "passwordHash" TEXT NOT NULL;
ALTER TABLE "Character" DROP COLUMN "inviteDigest";
DROP INDEX "Character_roomId_idx";
CREATE UNIQUE INDEX "Room_code_key" ON "Room"("code");
CREATE UNIQUE INDEX "Character_roomId_name_key" ON "Character"("roomId", "name");
COMMIT;
