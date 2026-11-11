ALTER TABLE "moderation_case" ADD COLUMN "dedupe_key" TEXT;
CREATE UNIQUE INDEX "moderation_case_dedupe_key_key" ON "moderation_case"("dedupe_key");
CREATE TABLE "account_signal" ("user_id" UUID NOT NULL,"day_key" TEXT NOT NULL,"network_hash" TEXT,"install_hash" TEXT,PRIMARY KEY("user_id","day_key"));
CREATE INDEX "account_signal_day_key_idx" ON "account_signal"("day_key");
