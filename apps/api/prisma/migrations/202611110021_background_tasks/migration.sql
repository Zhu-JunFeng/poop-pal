CREATE TABLE background_task (
 run_token text, key text PRIMARY KEY, kind text NOT NULL, status text NOT NULL DEFAULT 'queued',
 attempts integer NOT NULL DEFAULT 0, next_run_at timestamptz NOT NULL DEFAULT now(),
 lease_until timestamptz, error text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX background_task_due ON background_task(status,next_run_at);
