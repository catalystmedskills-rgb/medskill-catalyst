-- Content planning and production, on top of the content calendar. Additive and safe to run twice.
-- One row in content_posts is one content item from first idea to live post.

CREATE TABLE IF NOT EXISTS "content_campaigns" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "event_name" TEXT NOT NULL DEFAULT '',
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "event_starts" DATE,
    "event_ends" DATE,
    "utm_campaign" TEXT NOT NULL DEFAULT '',
    "goal" TEXT NOT NULL DEFAULT '',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_campaigns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_campaigns_dates_check" CHECK ("starts_on" <= "ends_on")
);

CREATE TABLE IF NOT EXISTS "content_speakers" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "staff_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "content_speakers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_speakers_name_key" ON "content_speakers"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "content_speakers_staff_id_key" ON "content_speakers"("staff_id");

CREATE TABLE IF NOT EXISTS "content_shoots" (
    "id" TEXT NOT NULL,
    "speaker_id" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 60,
    "location" TEXT NOT NULL DEFAULT '',
    "props" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "cancelled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "content_shoots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "content_shoots_starts_at_idx" ON "content_shoots"("starts_at");

ALTER TABLE "content_posts"
  ADD COLUMN IF NOT EXISTS "campaign_id" TEXT,
  ADD COLUMN IF NOT EXISTS "idea" TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS "idea_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "hook" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "pain_point" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "objective" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "pillar" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "cta" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "script" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "direction" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "script_state" TEXT NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS "script_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "captions" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "caption_pick" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "speaker_id" TEXT,
  ADD COLUMN IF NOT EXISTS "shoot_id" TEXT,
  ADD COLUMN IF NOT EXISTS "owner_id" TEXT,
  ADD COLUMN IF NOT EXISTS "editor_id" TEXT,
  ADD COLUMN IF NOT EXISTS "reviewer_id" TEXT,
  ADD COLUMN IF NOT EXISTS "raw_media" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS "raw_link" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "recorded_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "retake" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "step" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "step_at" TIMESTAMPTZ(6);

DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_idea_check" CHECK ("idea" IN ('proposed','changes','backlog','rejected','approved'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- An idea nobody approved can never reach review, scheduling or publishing, whatever the code does.
DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_unapproved_check" CHECK ("idea" = 'approved' OR "stage" IN ('make','draft'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_script_state_check" CHECK ("script_state" IN ('draft','review','changes','approved'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "content_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_speaker_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "content_speakers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "content_posts" ADD CONSTRAINT "content_posts_shoot_id_fkey" FOREIGN KEY ("shoot_id") REFERENCES "content_shoots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "content_shoots" ADD CONSTRAINT "content_shoots_speaker_id_fkey" FOREIGN KEY ("speaker_id") REFERENCES "content_speakers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
-- The same code (R01) may exist in two campaigns, never twice in one.
CREATE UNIQUE INDEX IF NOT EXISTS "content_posts_campaign_code_key" ON "content_posts"("campaign_id", "code") WHERE "campaign_id" IS NOT NULL AND "code" <> '';
CREATE INDEX IF NOT EXISTS "content_posts_shoot_id_idx" ON "content_posts"("shoot_id");

-- What an item looked like after each change that matters. Append-only.
CREATE TABLE IF NOT EXISTS "content_versions" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "actor_id" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_versions_post_id_number_key" ON "content_versions"("post_id", "number");

-- Every idea, script and final decision ever made. Append-only.
CREATE TABLE IF NOT EXISTS "content_decisions" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "gate" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "number" INTEGER NOT NULL,
    "staff_id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_decisions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_decisions_gate_check" CHECK ("gate" IN ('idea','script','final'))
);
CREATE INDEX IF NOT EXISTS "content_decisions_post_id_at_idx" ON "content_decisions"("post_id", "at" DESC);

CREATE OR REPLACE FUNCTION content_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
DROP TRIGGER IF EXISTS "content_versions_append_only" ON "content_versions";
CREATE TRIGGER "content_versions_append_only" BEFORE UPDATE OR DELETE ON "content_versions" FOR EACH ROW EXECUTE FUNCTION content_append_only();
DROP TRIGGER IF EXISTS "content_decisions_append_only" ON "content_decisions";
CREATE TRIGGER "content_decisions_append_only" BEFORE UPDATE OR DELETE ON "content_decisions" FOR EACH ROW EXECUTE FUNCTION content_append_only();

-- Who holds a slot for an item. At most one active booking each, so nothing is scheduled twice.
CREATE TABLE IF NOT EXISTS "content_bookings" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "external_id" TEXT,
    "content" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "actor_id" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_bookings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_bookings_one_active_key" ON "content_bookings"("post_id") WHERE "active";

-- Automation switches, and one row per time a rule fired. The key makes a rule fire once per reason.
CREATE TABLE IF NOT EXISTS "content_rules" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "content_rules_pkey" PRIMARY KEY ("key")
);
CREATE TABLE IF NOT EXISTS "content_rule_runs" (
    "id" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "dedupe" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "detail" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "content_rule_runs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_rule_runs_dedupe_key" ON "content_rule_runs"("dedupe");
CREATE INDEX IF NOT EXISTS "content_rule_runs_at_idx" ON "content_rule_runs"("at" DESC);

CREATE TABLE IF NOT EXISTS "content_metrics" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "measured_on" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "actor_id" TEXT,
    CONSTRAINT "content_metrics_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_metrics_value_check" CHECK ("value" >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS "content_metrics_post_id_metric_measured_on_key" ON "content_metrics"("post_id", "metric", "measured_on");

-- A person's job in content. Without a row, the staff role decides (src/modules/content/plan-rules.ts).
CREATE TABLE IF NOT EXISTS "content_members" (
    "staff_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    CONSTRAINT "content_members_pkey" PRIMARY KEY ("staff_id")
);

ALTER TABLE "content_comments" ADD COLUMN IF NOT EXISTS "at_seconds" INTEGER;
-- Follow-ups an automation created, so it can close them when the step is done.
ALTER TABLE "work_items" ADD COLUMN IF NOT EXISTS "content_post_id" TEXT, ADD COLUMN IF NOT EXISTS "content_step" TEXT;
CREATE INDEX IF NOT EXISTS "work_items_content_post_id_idx" ON "work_items"("content_post_id");

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['content_versions','content_decisions','content_bookings','content_rule_runs','content_metrics'] LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("post_id") REFERENCES "content_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE', t, t || '_post_id_fkey');
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['content_campaigns','content_speakers','content_shoots','content_versions','content_decisions','content_bookings','content_rules','content_rule_runs','content_metrics','content_members'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
  END LOOP;
END $$;
