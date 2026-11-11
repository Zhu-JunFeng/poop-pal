CREATE TABLE "reward_grant" ("id" UUID PRIMARY KEY,"user_id" UUID NOT NULL,"item_id" TEXT NOT NULL,"source_key" TEXT NOT NULL UNIQUE,"quantity" INTEGER NOT NULL CHECK ("quantity">0),"remaining" INTEGER NOT NULL CHECK ("remaining">=0 AND "remaining"<="quantity"),"expire_at" TIMESTAMPTZ,"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "reward_grant_user_id_item_id_idx" ON "reward_grant"("user_id","item_id");
CREATE TABLE "equipment" ("owner_key" TEXT NOT NULL,"slot" TEXT NOT NULL,"user_id" UUID NOT NULL,"item_id" TEXT NOT NULL,"team_id" UUID,PRIMARY KEY("owner_key","slot"));
CREATE INDEX "equipment_user_id_idx" ON "equipment"("user_id");
INSERT INTO "config" ("key","value") VALUES ('rewardsV1Start',to_jsonb(CURRENT_TIMESTAMP)) ON CONFLICT DO NOTHING;
