-- Zarin Cloths newsletter signups. Only the Worker secret role can access this table.
create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  consented_at timestamptz not null default now(),
  constraint newsletter_email_length check (char_length(email) between 5 and 254)
);

alter table public.newsletter_subscribers enable row level security;
revoke all on public.newsletter_subscribers from public, anon, authenticated;
grant select, insert on public.newsletter_subscribers to service_role;
