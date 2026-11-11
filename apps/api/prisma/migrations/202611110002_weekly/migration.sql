-- CreateTable
CREATE TABLE "team_weekly" (
    "team_id" UUID NOT NULL,
    "week_key" TEXT NOT NULL,
    "points" DECIMAL(12,2) NOT NULL,
    "multiplier" DECIMAL(4,2) NOT NULL,
    "rank" INTEGER,
    "settled" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "team_weekly_pkey" PRIMARY KEY ("team_id","week_key")
);

