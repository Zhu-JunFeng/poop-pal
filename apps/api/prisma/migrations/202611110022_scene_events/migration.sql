ALTER TABLE share_event ADD COLUMN event_key text UNIQUE;
ALTER TABLE team_application ADD COLUMN scene varchar(32);
