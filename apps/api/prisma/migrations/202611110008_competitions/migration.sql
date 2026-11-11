-- AlterTable
ALTER TABLE "team_weekly" ADD COLUMN     "settled_scope" TEXT;

-- CreateTable
CREATE TABLE "competition" (
    "week_key" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "multiplier" DECIMAL(4,2) NOT NULL,
    "starts_at" TIMESTAMPTZ NOT NULL,
    "ends_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_pkey" PRIMARY KEY ("week_key")
);

-- CreateTable
CREATE TABLE "competition_enrollment" (
    "team_id" UUID NOT NULL,
    "week_key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'registered',
    "multiplier" DECIMAL(4,2) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_enrollment_pkey" PRIMARY KEY ("team_id","week_key")
);

-- AddForeignKey
ALTER TABLE "competition_enrollment" ADD CONSTRAINT "competition_enrollment_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_enrollment" ADD CONSTRAINT "competition_enrollment_week_key_fkey" FOREIGN KEY ("week_key") REFERENCES "competition"("week_key") ON DELETE CASCADE ON UPDATE CASCADE;

