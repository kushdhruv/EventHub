-- Add optional human-readable description for events
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "description" TEXT;
