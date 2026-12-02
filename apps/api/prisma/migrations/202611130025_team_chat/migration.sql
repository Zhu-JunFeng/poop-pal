ALTER TABLE "team" ADD COLUMN "chatSeq" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "TeamChatMessage" (
 "id" UUID PRIMARY KEY, "teamId" UUID NOT NULL REFERENCES "team"("id") ON DELETE CASCADE,
 "userId" UUID NOT NULL REFERENCES "user"("id") ON DELETE CASCADE, "clientId" VARCHAR(100) NOT NULL,
 "seq" INTEGER NOT NULL, "text" VARCHAR(200), "sticker" INTEGER,
 "createdAt" TIMESTAMPTZ NOT NULL, "hiddenAt" TIMESTAMPTZ,
 CHECK (("text" IS NOT NULL AND "sticker" IS NULL) OR ("text" IS NULL AND "sticker" BETWEEN 1 AND 8))
);
CREATE UNIQUE INDEX "TeamChatMessage_teamId_seq_key" ON "TeamChatMessage"("teamId","seq");
CREATE UNIQUE INDEX "TeamChatMessage_userId_clientId_key" ON "TeamChatMessage"("userId","clientId");
CREATE INDEX "TeamChatMessage_teamId_createdAt_idx" ON "TeamChatMessage"("teamId","createdAt");
CREATE TABLE "team_chat_state" ("memberId" UUID PRIMARY KEY REFERENCES "team_member"("id") ON DELETE CASCADE,"episode" INTEGER NOT NULL DEFAULT 0,"readSeq" INTEGER NOT NULL DEFAULT 0,"activeAt" TIMESTAMPTZ,"notify" BOOLEAN NOT NULL DEFAULT false);
