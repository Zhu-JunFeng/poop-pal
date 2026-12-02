-- Preserve every existing response; intentional repeat responses are now permitted.
DROP INDEX "reaction_record_id_from_user_key";
CREATE INDEX "reaction_record_id_from_user_idx" ON "reaction"("record_id", "from_user");
