-- Unknown legacy snapshots/status timestamps remain NULL; no fabricated receipts.
ALTER TABLE "order" ADD COLUMN "snapshot" JSONB,ADD COLUMN "paid_at" TIMESTAMPTZ,ADD COLUMN "delivered_at" TIMESTAMPTZ,ADD COLUMN "refunded_at" TIMESTAMPTZ,ADD COLUMN "environment" INTEGER,ADD COLUMN "delivery_error" TEXT;
CREATE TABLE "payment_event" ("key" TEXT PRIMARY KEY,"order_id" UUID NOT NULL,"kind" TEXT NOT NULL,"evidence" JSONB NOT NULL,"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "payment_event_order_id_idx" ON "payment_event"("order_id");
