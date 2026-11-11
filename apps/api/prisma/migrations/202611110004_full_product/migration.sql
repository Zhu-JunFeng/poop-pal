-- CreateTable
CREATE TABLE "timer_draft" (
    "user_id" UUID NOT NULL,
    "id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL,
    "ended_at" TIMESTAMPTZ,
    "duration_s" INTEGER,

    CONSTRAINT "timer_draft_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "timer_draft_id_key" ON "timer_draft"("id");

-- AddForeignKey
ALTER TABLE "timer_draft" ADD CONSTRAINT "timer_draft_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A running draft has no duration; ended drafts retain an explicit zero.
ALTER TABLE "timer_draft" ADD CONSTRAINT "timer_draft_state_check" CHECK (
 ("ended_at" IS NULL AND "duration_s" IS NULL) OR
 ("ended_at" IS NOT NULL AND "duration_s" BETWEEN 0 AND 1800)
);
