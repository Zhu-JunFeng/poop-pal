CREATE TABLE "DirectChat" ("id" UUID PRIMARY KEY, "teamId" UUID NOT NULL, "memberA" UUID NOT NULL, "memberB" UUID NOT NULL, "seq" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMPTZ NOT NULL);
CREATE UNIQUE INDEX "DirectChat_memberA_memberB_key" ON "DirectChat"("memberA","memberB");
CREATE INDEX "DirectChat_teamId_idx" ON "DirectChat"("teamId");
CREATE TABLE "DirectMessage" ("id" UUID PRIMARY KEY, "chatId" UUID NOT NULL, "userId" UUID NOT NULL, "clientId" VARCHAR(100) NOT NULL, "seq" INTEGER NOT NULL, "text" VARCHAR(200), "sticker" INTEGER, "createdAt" TIMESTAMPTZ NOT NULL, "hiddenAt" TIMESTAMPTZ);
CREATE UNIQUE INDEX "DirectMessage_chatId_seq_key" ON "DirectMessage"("chatId","seq");
CREATE UNIQUE INDEX "DirectMessage_userId_clientId_key" ON "DirectMessage"("userId","clientId");
CREATE INDEX "DirectMessage_chatId_createdAt_idx" ON "DirectMessage"("chatId","createdAt");
CREATE TABLE "DirectChatState" ("id" UUID PRIMARY KEY, "chatId" UUID NOT NULL, "userId" UUID NOT NULL, "readSeq" INTEGER NOT NULL DEFAULT 0, "activeAt" TIMESTAMPTZ, "notify" BOOLEAN NOT NULL DEFAULT false, "episode" INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX "DirectChatState_chatId_userId_key" ON "DirectChatState"("chatId","userId");
