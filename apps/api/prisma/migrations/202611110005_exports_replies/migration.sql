-- AlterTable
ALTER TABLE "reaction" ADD COLUMN     "text" VARCHAR(40),
ALTER COLUMN "sticker" DROP NOT NULL;

-- CreateTable
CREATE TABLE "data_export" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "format" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_export_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "data_export_expires_at_idx" ON "data_export"("expires_at");

-- AddForeignKey
ALTER TABLE "data_export" ADD CONSTRAINT "data_export_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Old sticker rows remain unchanged; new responses contain exactly one payload.
ALTER TABLE "reaction" ADD CONSTRAINT "reaction_payload_check" CHECK (
 ("sticker" IS NOT NULL AND "sticker" BETWEEN 1 AND 8 AND "text" IS NULL) OR
 ("sticker" IS NULL AND "text" IS NOT NULL AND length(trim("text")) BETWEEN 1 AND 40)
);
ALTER TABLE "timer_draft" DROP CONSTRAINT "timer_draft_state_check";
ALTER TABLE "timer_draft" ADD CONSTRAINT "timer_draft_state_check" CHECK (
 ("ended_at" IS NULL AND "duration_s" IS NULL) OR
 ("ended_at" IS NOT NULL AND "duration_s" IS NOT NULL AND "duration_s" BETWEEN 0 AND 1800)
);
