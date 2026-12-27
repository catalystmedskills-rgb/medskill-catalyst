-- Social content calendar. Additive and safe to run twice.
DO $$ BEGIN
  CREATE TYPE "ContentStage" AS ENUM ('make', 'draft', 'review', 'sending', 'scheduled', 'published');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "content_posts" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "time" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "brief" TEXT NOT NULL DEFAULT '',
    "link" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT '',
    "maker" TEXT NOT NULL DEFAULT '',
    "due" DATE,
    "measure" TEXT NOT NULL DEFAULT '',
    "media" JSONB NOT NULL DEFAULT '[]',
    "media_urls" JSONB NOT NULL DEFAULT '[]',
    "stage" "ContentStage" NOT NULL DEFAULT 'make',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "publish_url" TEXT,
    "outcome" TEXT NOT NULL DEFAULT '',
    "scheduled_id" TEXT,
    "queue_problem" TEXT NOT NULL DEFAULT '',
    "buffer_files" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_posts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_events" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "actor_id" TEXT,
    "text" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_approvals" (
    "post_id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "content" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_approvals_pkey" PRIMARY KEY ("post_id","staff_id")
);

CREATE TABLE IF NOT EXISTS "content_approvers" (
    "staff_id" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_approvers_pkey" PRIMARY KEY ("staff_id")
);

CREATE TABLE IF NOT EXISTS "content_comments" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_comments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_ideas" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "platform" TEXT NOT NULL,
    "actor_id" TEXT,
    "post_id" TEXT,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_ideas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_tasks" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "sort_order" INTEGER,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "done_at" TIMESTAMPTZ(6),
    "done_by_id" TEXT,
    "actor_id" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "content_media" (
    "id" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "ready" BOOLEAN NOT NULL DEFAULT false,
    "actor_id" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_media_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "content_posts_date_idx" ON "content_posts"("date");

CREATE INDEX IF NOT EXISTS "content_events_post_id_at_idx" ON "content_events"("post_id", "at" DESC);

CREATE INDEX IF NOT EXISTS "content_comments_post_id_idx" ON "content_comments"("post_id");

CREATE UNIQUE INDEX IF NOT EXISTS "content_media_storage_key_key" ON "content_media"("storage_key");

DO $$ BEGIN
  ALTER TABLE "content_events" ADD CONSTRAINT "content_events_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "content_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "content_approvals" ADD CONSTRAINT "content_approvals_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "content_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "content_approvals" ADD CONSTRAINT "content_approvals_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "content_approvers" ADD CONSTRAINT "content_approvers_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "content_comments" ADD CONSTRAINT "content_comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "content_posts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Server-only, like the other CRM tables.
ALTER TABLE "content_posts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_events" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_approvals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_approvers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_ideas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "content_media" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "content_posts", "content_events", "content_approvals", "content_approvers", "content_comments", "content_ideas", "content_tasks", "content_media" FROM anon, authenticated;
