-- Admin hub follow-ups. Additive and safe to run twice.
DO $$ BEGIN
  CREATE TYPE "WorkArea" AS ENUM ('LEADS', 'HIRING', 'WORKSHOP', 'MASTERCLASS', 'ALUMNI', 'INVOICES', 'CONTENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "work_items" (
  "id" TEXT NOT NULL,
  "area" "WorkArea" NOT NULL,
  "lead_id" BIGINT,
  "title" TEXT NOT NULL,
  "next_step" TEXT NOT NULL,
  "notes" TEXT,
  "owner_id" TEXT,
  "due_on" DATE NOT NULL,
  "completed_at" TIMESTAMPTZ(6),
  "completed_by_id" TEXT,
  "created_by_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "work_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "work_items_completed_at_due_on_idx" ON "work_items"("completed_at", "due_on");
CREATE INDEX IF NOT EXISTS "work_items_owner_id_idx" ON "work_items"("owner_id");
CREATE INDEX IF NOT EXISTS "work_items_lead_id_idx" ON "work_items"("lead_id");

DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_completed_by_id_fkey" FOREIGN KEY ("completed_by_id") REFERENCES "staff_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Server-only, like the other CRM tables.
ALTER TABLE "work_items" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "work_items" FROM anon, authenticated;
