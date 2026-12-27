-- Business workspace: personal work, handoffs, notices, people and payment exceptions.
-- Additive and safe to repeat. No existing row changes meaning.

-- Follow-ups gain a state, a priority and the people around them. "Completed" stays completed_at.
ALTER TABLE "work_items"
    ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'task',
    ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'assigned',
    ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'normal',
    ADD COLUMN IF NOT EXISTS "blocked_reason" TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "collaborator_ids" TEXT[] NOT NULL DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS "depends_on_id" TEXT;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_state_check" CHECK ("state" IN ('assigned','in_progress','waiting','blocked','in_review','cancelled'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_priority_check" CHECK ("priority" IN ('low','normal','high','urgent'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "work_items" ADD CONSTRAINT "work_items_depends_on_id_fkey" FOREIGN KEY ("depends_on_id") REFERENCES "work_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- One open request of a kind, per person, per post: pressing the button twice is one request.
CREATE UNIQUE INDEX IF NOT EXISTS "work_items_one_open_request_key" ON "work_items"("content_post_id", "kind", "created_by_id") WHERE "completed_at" IS NULL AND "kind" <> 'task';

CREATE TABLE IF NOT EXISTS "work_comments" (
    "id" TEXT NOT NULL,
    "work_item_id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "link" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "work_comments_work_item_id_idx" ON "work_comments"("work_item_id");

-- Who someone is at work. Their sign-in and role stay in staff_users.
CREATE TABLE IF NOT EXISTS "staff_profiles" (
    "staff_id" TEXT NOT NULL,
    "department" TEXT NOT NULL DEFAULT '',
    "designation" TEXT NOT NULL DEFAULT '',
    "manager_id" TEXT,
    "work_scope" TEXT NOT NULL DEFAULT 'own',
    "lead_scope" TEXT NOT NULL DEFAULT 'own',
    "muted" TEXT[] NOT NULL DEFAULT '{}',
    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("staff_id"),
    CONSTRAINT "staff_profiles_work_scope_check" CHECK ("work_scope" IN ('own','team','department','org')),
    CONSTRAINT "staff_profiles_lead_scope_check" CHECK ("lead_scope" IN ('own','team','all'))
);

-- In-app notices. The key makes one reason notify a person once.
CREATE TABLE IF NOT EXISTS "notifications" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "href" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "notifications_staff_id_dedupe_key" ON "notifications"("staff_id", "dedupe");
CREATE INDEX IF NOT EXISTS "notifications_staff_id_at_idx" ON "notifications"("staff_id", "at" DESC);

-- Every file handed over for a post, and the script it was made from. Never overwritten.
CREATE TABLE IF NOT EXISTS "content_takes" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "media_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "actor_id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_takes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_takes_kind_check" CHECK ("kind" IN ('raw','final')),
    CONSTRAINT "content_takes_state_check" CHECK ("state" IN ('used','held','declined'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_takes_post_id_media_id_kind_key" ON "content_takes"("post_id", "media_id", "kind");
CREATE INDEX IF NOT EXISTS "content_takes_media_id_idx" ON "content_takes"("media_id");

-- The start time the speaker said yes to. Moving the shoot makes this stop matching, so it is asked again.
ALTER TABLE "content_shoots" ADD COLUMN IF NOT EXISTS "confirmed_for" TIMESTAMPTZ(6);

-- Money Razorpay confirmed that no order here explains.
CREATE TABLE IF NOT EXISTS "payment_cases" (
    "id" TEXT NOT NULL,
    "provider_payment_id" TEXT NOT NULL,
    "provider_order_id" TEXT NOT NULL DEFAULT '',
    "amount_paise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "method" TEXT NOT NULL DEFAULT '',
    "payer_email" TEXT NOT NULL DEFAULT '',
    "payer_phone" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'open',
    "owner_id" TEXT,
    "matched_type" TEXT NOT NULL DEFAULT '',
    "matched_id" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),
    "closed_by_id" TEXT,
    CONSTRAINT "payment_cases_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_cases_state_check" CHECK ("state" IN ('open','matched','refund_requested','refunded'))
);
CREATE UNIQUE INDEX IF NOT EXISTS "payment_cases_provider_payment_id_key" ON "payment_cases"("provider_payment_id");
-- One payment can settle a record once.
CREATE UNIQUE INDEX IF NOT EXISTS "payment_cases_matched_key" ON "payment_cases"("matched_type", "matched_id") WHERE "state" = 'matched' AND "matched_type" <> 'other';

DO $$
DECLARE r RECORD; t TEXT;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('work_comments','work_item_id','work_items','CASCADE'), ('work_comments','staff_id','staff_users','RESTRICT'),
    ('staff_profiles','staff_id','staff_users','CASCADE'), ('staff_profiles','manager_id','staff_users','SET NULL'),
    ('notifications','staff_id','staff_users','CASCADE'),
    ('content_takes','post_id','content_posts','RESTRICT'), ('content_takes','media_id','content_media','RESTRICT'), ('content_takes','actor_id','staff_users','RESTRICT'),
    ('payment_cases','owner_id','staff_users','SET NULL'), ('payment_cases','closed_by_id','staff_users','SET NULL')
  ) AS v(tbl, col, target, act) LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %I(%I) ON DELETE %s ON UPDATE CASCADE', r.tbl, r.tbl || '_' || r.col || '_fkey', r.col, r.target, 'id', r.act);
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['work_comments','staff_profiles','notifications','content_takes','payment_cases'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
  END LOOP;
END $$;
