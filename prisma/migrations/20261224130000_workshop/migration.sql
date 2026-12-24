-- CreateTable
CREATE TABLE IF NOT EXISTS "workshop_bookings" (
    "id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "attribution" JSONB NOT NULL,
    "whatsapp" BOOLEAN NOT NULL DEFAULT false,
    "followup" BOOLEAN NOT NULL DEFAULT false,
    "consentVersion" TEXT NOT NULL,
    "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "orderId" TEXT,
    "paymentId" TEXT,
    "amount" INTEGER NOT NULL,
    "paid" TIMESTAMP(3),
    "refunded" TIMESTAMP(3),
    "attended1" BOOLEAN NOT NULL DEFAULT false,
    "attended2" BOOLEAN NOT NULL DEFAULT false,
    "upgraded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "workshop_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "workshop_messages" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "due" TIMESTAMP(3) NOT NULL,
    "sent" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "workshop_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_bookings_orderId_key" ON "workshop_bookings"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_bookings_paymentId_key" ON "workshop_bookings"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_bookings_event_email_key" ON "workshop_bookings"("event", "email");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_bookings_event_phone_key" ON "workshop_bookings"("event", "phone");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "workshop_messages_sent_due_idx" ON "workshop_messages"("sent", "due");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "workshop_messages_bookingId_kind_key" ON "workshop_messages"("bookingId", "kind");

-- AddForeignKey
DO $$ BEGIN
ALTER TABLE "workshop_messages" ADD CONSTRAINT "workshop_messages_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "workshop_bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


ALTER TABLE "workshop_bookings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workshop_messages" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON workshop_bookings, workshop_messages FROM anon, authenticated;
