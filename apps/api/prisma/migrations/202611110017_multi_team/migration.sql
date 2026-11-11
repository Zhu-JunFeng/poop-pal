-- Existing memberships are preserved, including when a subscription expires.
DROP INDEX "active_team_type";
CREATE UNIQUE INDEX "active_couple_team" ON "team_member"("user_id") WHERE "left_at" IS NULL AND "type"='couple';
CREATE FUNCTION enforce_pal_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.left_at IS NULL AND NEW.type='pal' THEN
  PERFORM id FROM "user" WHERE id=NEW.user_id FOR UPDATE;
  IF (SELECT count(*) FROM team_member WHERE user_id=NEW.user_id AND type='pal' AND left_at IS NULL AND id<>NEW.id)>=3 THEN
   RAISE EXCEPTION 'pal team hard capacity exceeded' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER pal_capacity BEFORE INSERT OR UPDATE ON team_member FOR EACH ROW EXECUTE FUNCTION enforce_pal_capacity();
