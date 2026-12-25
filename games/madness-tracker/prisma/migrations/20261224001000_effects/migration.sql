CREATE TYPE "Resolution" AS ENUM ('expired', 'cured');

CREATE TABLE "Effect" (
  "id" TEXT NOT NULL,
  "characterId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "roll" INTEGER NOT NULL,
  "description" TEXT NOT NULL,
  "duration" INTEGER,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolution" "Resolution",
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "Effect_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Effect_characterId_recordedAt_idx" ON "Effect" ("characterId", "recordedAt");
ALTER TABLE "Effect" ADD CONSTRAINT "Effect_characterId_fkey"
  FOREIGN KEY ("characterId") REFERENCES "Character" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
