-- One-time update for the existing Zarin Cloths database.
-- Removed products stay in the database so past orders remain intact.
alter table public.products add column if not exists archived_at timestamptz;
