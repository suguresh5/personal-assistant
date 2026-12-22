create table public.automatic_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('windows', 'android')),
  device_name text,
  app_name text not null check (char_length(app_name) <= 200),
  category text not null default 'other'
    check (category in ('productive', 'learning', 'communication', 'entertainment', 'social', 'health', 'utility', 'other')),
  active_seconds integer not null default 0 check (active_seconds >= 0),
  idle_seconds integer not null default 0 check (idle_seconds >= 0),
  observed_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, source, device_name, app_name, observed_at)
);

create index automatic_activity_events_owner_time_idx
  on public.automatic_activity_events (user_id, observed_at desc);

alter table public.automatic_activity_events enable row level security;

create policy automatic_activity_events_owner_access
  on public.automatic_activity_events
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.automatic_activity_events from anon;
grant select, insert, update, delete on public.automatic_activity_events to authenticated;
