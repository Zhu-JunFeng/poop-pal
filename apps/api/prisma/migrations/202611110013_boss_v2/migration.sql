-- Starts at the next competition week; existing bosses and historical weeks remain unchanged.
INSERT INTO "config" ("key","value") VALUES ('bossV2EffectiveWeek',to_jsonb(to_char(date_trunc('week',CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai' - interval '4 hours') + interval '7 days','YYYY-MM-DD'))) ON CONFLICT DO NOTHING;
ALTER TABLE "boss" ADD COLUMN "rule_version" TEXT;
