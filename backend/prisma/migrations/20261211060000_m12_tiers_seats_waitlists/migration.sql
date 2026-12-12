-- M12: Booking short reference codes, Ticket Categories (Tiers), Assigned Seat Selection, and Waitlists

CREATE TYPE "SeatStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'BOOKED');
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'PROMOTED', 'EXPIRED', 'CANCELLED');

ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "reference_code" TEXT,
  ADD COLUMN IF NOT EXISTS "category_id" UUID,
  ADD COLUMN IF NOT EXISTS "category_name" TEXT,
  ADD COLUMN IF NOT EXISTS "seat_labels" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "bookings"
SET "reference_code" = 'EH-' || UPPER(SUBSTR(REPLACE("id"::text, '-', ''), 1, 6))
WHERE "reference_code" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "bookings_reference_code_key" ON "bookings"("reference_code");

CREATE TABLE "ticket_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "price_minor" INTEGER NOT NULL CHECK ("price_minor" >= 0),
  "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "capacity" INTEGER NOT NULL CHECK ("capacity" >= 0),
  "seats_available" INTEGER NOT NULL CHECK ("seats_available" >= 0 AND "seats_available" <= "capacity"),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ticket_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticket_categories_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ticket_categories_event_id_name_key" ON "ticket_categories"("event_id", "name");
CREATE INDEX "ticket_categories_event_id_idx" ON "ticket_categories"("event_id");

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "ticket_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "event_seats" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "category_id" UUID,
  "section" TEXT NOT NULL DEFAULT 'Main',
  "row_label" TEXT NOT NULL,
  "seat_number" INTEGER NOT NULL CHECK ("seat_number" > 0),
  "seat_code" TEXT NOT NULL,
  "status" "SeatStatus" NOT NULL DEFAULT 'AVAILABLE',
  "booking_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "event_seats_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "event_seats_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "event_seats_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "ticket_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "event_seats_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "event_seats_event_id_seat_code_key" ON "event_seats"("event_id", "seat_code");
CREATE INDEX "event_seats_event_id_status_idx" ON "event_seats"("event_id", "status");
CREATE INDEX "event_seats_booking_id_idx" ON "event_seats"("booking_id");

CREATE TABLE "waitlist_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "category_id" UUID,
  "requested_tickets" INTEGER NOT NULL CHECK ("requested_tickets" >= 1),
  "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
  "promoted_booking_id" UUID,
  "expires_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "waitlist_entries_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "waitlist_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "waitlist_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "ticket_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "waitlist_entries_event_id_status_created_at_idx" ON "waitlist_entries"("event_id", "status", "created_at");
CREATE INDEX "waitlist_entries_user_id_created_at_idx" ON "waitlist_entries"("user_id", "created_at" DESC);
CREATE UNIQUE INDEX "waitlist_entries_active_user_event_idx" ON "waitlist_entries"("event_id", "user_id") WHERE "status" IN ('WAITING', 'PROMOTED');
