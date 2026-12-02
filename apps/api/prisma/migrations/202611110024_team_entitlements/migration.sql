CREATE TABLE team_entitlement (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),team_id uuid NOT NULL,item_id text NOT NULL,source_key text NOT NULL UNIQUE,expire_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX team_entitlement_items ON team_entitlement(team_id,item_id);
