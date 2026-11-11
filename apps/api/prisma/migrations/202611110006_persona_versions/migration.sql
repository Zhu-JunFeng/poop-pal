-- CreateTable
CREATE TABLE "persona_version" (
    "user_id" UUID NOT NULL,
    "version" TEXT NOT NULL,
    "answers" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "persona_version_pkey" PRIMARY KEY ("user_id","version")
);

-- AddForeignKey
ALTER TABLE "persona_version" ADD CONSTRAINT "persona_version_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

