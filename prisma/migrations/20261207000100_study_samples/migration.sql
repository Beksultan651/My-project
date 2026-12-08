CREATE TYPE "StudySampleKind" AS ENUM ('TASK', 'MESSAGE', 'EXPENSE', 'ANNOUNCEMENT', 'BUDGET');

CREATE TABLE "StudySample" (
    "id" TEXT NOT NULL,
    "kind" "StudySampleKind" NOT NULL,
    "position" INTEGER NOT NULL,
    "text" JSONB NOT NULL,
    "category" JSONB,
    "amount" BIGINT,
    "isSample" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "StudySample_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StudySample_isSample_kind_position_idx" ON "StudySample"("isSample", "kind", "position");
