create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  cadence text not null default 'daily' check (cadence in ('daily', 'weekdays', 'weekly')),
  time_of_day time,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index routines_user_active_idx on public.routines (user_id, is_active);

alter table public.routines enable row level security;

create policy routines_owner_access
  on public.routines
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.routines from anon;
grant select, insert, update, delete on public.routines to authenticated;

create trigger routines_set_updated_at
  before update on public.routines
  for each row execute function public.set_updated_at();
