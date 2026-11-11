CREATE TABLE "collection_entry" ("user_id" UUID NOT NULL,"entry_id" TEXT NOT NULL,"progress" INTEGER NOT NULL,"unlocked_at" TIMESTAMPTZ,"version" TEXT NOT NULL DEFAULT 'games-v1',PRIMARY KEY("user_id","entry_id"));
CREATE TABLE "board_progress" ("team_id" UUID PRIMARY KEY,"steps" INTEGER NOT NULL,"points" DECIMAL(14,2) NOT NULL,"updated_at" TIMESTAMPTZ NOT NULL,"version" TEXT NOT NULL DEFAULT 'games-v1');
INSERT INTO "config" ("key","value") VALUES ('gamesV1Start',to_jsonb(CURRENT_TIMESTAMP)) ON CONFLICT DO NOTHING;
