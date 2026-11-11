ALTER TABLE boss ADD COLUMN settled_at timestamptz, ADD COLUMN outcome text;
INSERT INTO config(key,value) VALUES ('bossSettlementStart',to_jsonb(now()::text)) ON CONFLICT DO NOTHING;
