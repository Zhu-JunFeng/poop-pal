-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "openid" TEXT NOT NULL,
    "nickname" TEXT NOT NULL DEFAULT '匿名蹲友',
    "invite_code" TEXT NOT NULL,
    "settings" JSONB NOT NULL DEFAULT '{"visibility":"team","noteVisible":false,"theme":"light","sound":true,"lastOneNotify":false}',
    "power" INTEGER NOT NULL DEFAULT 0,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "max_streak" INTEGER NOT NULL DEFAULT 0,
    "last_record_day" TEXT,
    "rescue_used_at" TIMESTAMPTZ,
    "persona_code" TEXT,
    "birthday" TEXT,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "ts" TIMESTAMPTZ NOT NULL,
    "day_key" TEXT NOT NULL,
    "shape" INTEGER NOT NULL,
    "feeling" INTEGER,
    "duration_s" INTEGER,
    "place_tag" TEXT,
    "note" TEXT,
    "is_backfill" BOOLEAN NOT NULL DEFAULT false,
    "counted" BOOLEAN NOT NULL DEFAULT false,
    "review" TEXT NOT NULL,
    "review_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "buddy" (
    "id" UUID NOT NULL,
    "a_user" UUID NOT NULL,
    "b_user" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accepted_at" TIMESTAMPTZ,

    CONSTRAINT "buddy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reaction" (
    "id" UUID NOT NULL,
    "record_id" UUID NOT NULL,
    "from_user" UUID NOT NULL,
    "to_user" UUID NOT NULL,
    "sticker" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team" (
    "id" UUID NOT NULL,
    "name" VARCHAR(12) NOT NULL,
    "type" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "code_expire_at" TIMESTAMPTZ NOT NULL,
    "crest_seed" INTEGER NOT NULL,
    "require_approval" BOOLEAN NOT NULL DEFAULT false,
    "shard_id" UUID,
    "season_points" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "suspect" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disbanded_at" TIMESTAMPTZ,

    CONSTRAINT "team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_member" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "joined_at" TIMESTAMPTZ NOT NULL,
    "left_at" TIMESTAMPTZ,

    CONSTRAINT "team_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_application" (
    "id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_daily" (
    "team_id" UUID NOT NULL,
    "day_key" TEXT NOT NULL,
    "s" DECIMAL(6,2) NOT NULL,
    "k" DECIMAL(4,3) NOT NULL,
    "member_scores" JSONB NOT NULL,
    "full_attendance" BOOLEAN NOT NULL,
    "settled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "team_daily_pkey" PRIMARY KEY ("team_id","day_key")
);

-- CreateTable
CREATE TABLE "league_shard" (
    "id" UUID NOT NULL,
    "pool" INTEGER NOT NULL,
    "season_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "league_shard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_season" (
    "team_id" UUID NOT NULL,
    "season_key" TEXT NOT NULL,
    "points" DECIMAL(12,2) NOT NULL,
    "rank" INTEGER,

    CONSTRAINT "team_season_pkey" PRIMARY KEY ("team_id","season_key")
);

-- CreateTable
CREATE TABLE "boss" (
    "team_id" UUID NOT NULL,
    "week_key" TEXT NOT NULL,
    "hp" DECIMAL(8,2) NOT NULL,
    "damage" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "claimed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "boss_pkey" PRIMARY KEY ("team_id","week_key")
);

-- CreateTable
CREATE TABLE "weekly_report" (
    "team_id" UUID NOT NULL,
    "week_key" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_report_pkey" PRIMARY KEY ("team_id","week_key")
);

-- CreateTable
CREATE TABLE "achievement" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,
    "condition" JSONB NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "achievement_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "user_achievement" (
    "user_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "unlocked_at" TIMESTAMPTZ,

    CONSTRAINT "user_achievement_pkey" PRIMARY KEY ("user_id","code")
);

-- CreateTable
CREATE TABLE "test_result" (
    "user_id" UUID NOT NULL,
    "answers" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "test_result_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "hall_event" (
    "id" SERIAL NOT NULL,
    "team_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hall_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hall_snapshot" (
    "scope" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hall_snapshot_pkey" PRIMARY KEY ("scope")
);

-- CreateTable
CREATE TABLE "share" (
    "scene" VARCHAR(32) NOT NULL,
    "user_id" UUID,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_pkey" PRIMARY KEY ("scene")
);

-- CreateTable
CREATE TABLE "share_event" (
    "id" UUID NOT NULL,
    "scene" VARCHAR(32) NOT NULL,
    "action" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_grant" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "template" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_grant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "template" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency" (
    "key" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "idempotency_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "job_run" (
    "key" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_run_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "actor" TEXT,
    "action" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "price_fen" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order" (
    "id" UUID NOT NULL,
    "out_trade_no" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "product_id" TEXT NOT NULL,
    "amount_fen" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'created',
    "wx_order_id" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entitlement" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "product_id" TEXT NOT NULL,
    "source_key" TEXT NOT NULL,
    "expire_at" TIMESTAMPTZ,

    CONSTRAINT "entitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "config" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,

    CONSTRAINT "config_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_openid_key" ON "user"("openid");

-- CreateIndex
CREATE UNIQUE INDEX "user_invite_code_key" ON "user"("invite_code");

-- CreateIndex
CREATE INDEX "record_user_id_ts_idx" ON "record"("user_id", "ts");

-- CreateIndex
CREATE INDEX "record_day_key_user_id_idx" ON "record"("day_key", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "buddy_a_user_b_user_key" ON "buddy"("a_user", "b_user");

-- CreateIndex
CREATE UNIQUE INDEX "reaction_record_id_from_user_key" ON "reaction"("record_id", "from_user");

-- CreateIndex
CREATE UNIQUE INDEX "team_code_key" ON "team"("code");

-- CreateIndex
CREATE INDEX "team_member_team_id_left_at_idx" ON "team_member"("team_id", "left_at");

-- CreateIndex
CREATE INDEX "team_member_user_id_left_at_idx" ON "team_member"("user_id", "left_at");

-- CreateIndex
CREATE UNIQUE INDEX "team_application_team_id_user_id_key" ON "team_application"("team_id", "user_id");

-- CreateIndex
CREATE INDEX "hall_event_team_id_id_idx" ON "hall_event"("team_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_key_key" ON "notification"("key");

-- CreateIndex
CREATE UNIQUE INDEX "order_out_trade_no_key" ON "order"("out_trade_no");

-- CreateIndex
CREATE UNIQUE INDEX "order_wx_order_id_key" ON "order"("wx_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "entitlement_source_key_key" ON "entitlement"("source_key");

-- Prisma cannot express partial uniqueness. Keep these constraints in migrations.
CREATE UNIQUE INDEX active_team_type ON team_member(user_id,type) WHERE left_at IS NULL;
CREATE UNIQUE INDEX active_team_member ON team_member(team_id,user_id) WHERE left_at IS NULL;
ALTER TABLE record ADD CONSTRAINT record_shape CHECK (shape BETWEEN 1 AND 7);
ALTER TABLE record ADD CONSTRAINT record_feeling CHECK (feeling IS NULL OR feeling BETWEEN 1 AND 5);
ALTER TABLE record ADD CONSTRAINT record_duration CHECK (duration_s IS NULL OR duration_s BETWEEN 0 AND 1800);
ALTER TABLE record ADD CONSTRAINT record_backfill CHECK (NOT is_backfill OR NOT counted);
ALTER TABLE buddy ADD CONSTRAINT buddy_distinct CHECK (a_user <> b_user);
CREATE UNIQUE INDEX buddy_pair ON buddy(LEAST(a_user,b_user),GREATEST(a_user,b_user));
ALTER TABLE team ADD CONSTRAINT team_type CHECK (type IN ('pal','couple'));
