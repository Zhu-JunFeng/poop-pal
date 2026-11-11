CREATE TABLE "prediction" ("id" UUID PRIMARY KEY,"user_id" UUID NOT NULL,"target_id" UUID NOT NULL,"day_key" TEXT NOT NULL,"guessed_at" TIMESTAMPTZ NOT NULL,"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,"status" TEXT NOT NULL DEFAULT 'pending',"record_id" UUID,"error_minutes" DOUBLE PRECISION,"version" TEXT NOT NULL DEFAULT 'games-v1');
CREATE UNIQUE INDEX "prediction_user_id_day_key_key" ON "prediction"("user_id","day_key");
CREATE INDEX "prediction_status_idx" ON "prediction"("status");
CREATE INDEX "prediction_target_id_idx" ON "prediction"("target_id");
