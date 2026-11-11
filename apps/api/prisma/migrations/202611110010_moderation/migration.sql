-- New cases only. Old report audit logs remain historical logs, not fabricated reviews.
CREATE TABLE "operator" ("user_id" UUID PRIMARY KEY, "role" TEXT NOT NULL, "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE "moderation_case" ("id" UUID PRIMARY KEY, "reporter_id" UUID, "subject_id" UUID, "target_type" TEXT NOT NULL, "target_id" TEXT NOT NULL, "reason" TEXT NOT NULL, "evidence" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'pending', "decision" TEXT, "resolution" TEXT, "appeal" TEXT, "version" INTEGER NOT NULL DEFAULT 1, "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, "updated_at" TIMESTAMPTZ NOT NULL);
CREATE INDEX "moderation_case_status_created_at_idx" ON "moderation_case"("status", "created_at");
CREATE INDEX "moderation_case_reporter_id_idx" ON "moderation_case"("reporter_id");
CREATE INDEX "moderation_case_subject_id_idx" ON "moderation_case"("subject_id");
ALTER TABLE "hall_event" ADD COLUMN "hidden_at" TIMESTAMPTZ;
