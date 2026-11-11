CREATE TABLE "personal_report" ("id" UUID PRIMARY KEY,"user_id" UUID NOT NULL,"kind" TEXT NOT NULL,"period" TEXT NOT NULL,"payload" JSONB NOT NULL,"entitlement_id" UUID UNIQUE,"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,"version" TEXT NOT NULL DEFAULT 'reports-v1');
CREATE UNIQUE INDEX "personal_report_user_id_kind_period_key" ON "personal_report"("user_id","kind","period");
