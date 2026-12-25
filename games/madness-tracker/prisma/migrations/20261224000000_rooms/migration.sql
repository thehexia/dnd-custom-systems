CREATE TABLE "Room" (
  "id" TEXT NOT NULL,
  "dmDigest" TEXT NOT NULL,
  CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Character" (
  "id" TEXT NOT NULL,
  "roomId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "inviteDigest" TEXT NOT NULL,
  CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Room_dmDigest_key" ON "Room" ("dmDigest");
CREATE UNIQUE INDEX "Character_inviteDigest_key" ON "Character" ("inviteDigest");
CREATE INDEX "Character_roomId_idx" ON "Character" ("roomId");
ALTER TABLE "Character" ADD CONSTRAINT "Character_roomId_fkey"
  FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
