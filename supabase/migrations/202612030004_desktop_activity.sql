create table public.desktop_activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  app_name text not null check (char_length(app_name) <= 200),
  idle_seconds integer not null check (idle_seconds >= 0),
  active_seconds integer not null check (active_seconds >= 0),
  sampled_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index desktop_activity_user_sampled_idx
  on public.desktop_activity (user_id, sampled_at desc);

alter table public.desktop_activity enable row level security;

create policy desktop_activity_owner_access
  on public.desktop_activity
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.desktop_activity from anon;
grant select, insert, update, delete on public.desktop_activity to authenticated;
