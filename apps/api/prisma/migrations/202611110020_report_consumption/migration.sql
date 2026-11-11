ALTER TABLE entitlement ADD COLUMN consumed_at timestamptz;
-- Only existing report evidence establishes consumption; unknown credits stay unused.
UPDATE entitlement e SET consumed_at = r.created_at FROM personal_report r WHERE r.entitlement_id = e.id;
