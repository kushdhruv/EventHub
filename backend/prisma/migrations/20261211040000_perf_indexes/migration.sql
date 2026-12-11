-- Enable pg_trgm for fast case-insensitive substring search (ILIKE / contains)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "events_name_trgm_idx" ON "events" USING GIN ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "events_venue_trgm_idx" ON "events" USING GIN ("venue" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "events_code_trgm_idx" ON "events" USING GIN ("code" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "events_archived_starts_at_idx" ON "events" ("archived_at", "starts_at");
