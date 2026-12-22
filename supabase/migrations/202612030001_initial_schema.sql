create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  primary_focus text check (char_length(primary_focus) <= 120),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  area text not null,
  target_date date,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  category text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz,
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  cadence text not null default 'daily',
  target_count integer not null default 1 check (target_count > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  habit_id uuid not null,
  log_date date not null,
  completed_count integer not null default 0 check (completed_count >= 0),
  notes text,
  created_at timestamptz not null default now(),
  unique (habit_id, log_date),
  foreign key (habit_id, user_id) references public.habits (id, user_id) on delete cascade
);

create table public.learning_paths (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  subject text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.learning_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  learning_path_id uuid not null,
  title text not null,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (learning_path_id, user_id) references public.learning_paths (id, user_id) on delete cascade
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null,
  title text not null,
  due_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (project_id, user_id) references public.projects (id, user_id) on delete cascade
);

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  planned_duration_minutes integer check (planned_duration_minutes > 0),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_name text not null,
  platform text not null,
  last_sync_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.tracking_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  permission_type text not null check (permission_type in ('windows_activity', 'health', 'github', 'financial', 'cloud_sync', 'ai_processing')),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, permission_type)
);

create table public.daily_summaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  summary_date date not null,
  content jsonb not null default '{}'::jsonb,
  source text not null default 'measured',
  created_at timestamptz not null default now(),
  unique (user_id, summary_date)
);

create table public.health_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  record_type text not null,
  value numeric not null,
  unit text not null,
  recorded_at timestamptz not null,
  source text not null default 'manual',
  created_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'USD',
  category text not null,
  description text,
  spent_at date not null,
  source text not null default 'manual',
  created_at timestamptz not null default now()
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'USD',
  period_start date not null,
  period_end date not null,
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table public.github_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  external_user_id text not null,
  username text not null,
  connected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, external_user_id)
);

create table public.agent_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.agent_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  content text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  action_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending_approval' check (status in ('pending_approval', 'approved', 'rejected', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period_start date not null,
  period_end date not null,
  content jsonb not null default '{}'::jsonb,
  source text not null default 'measured',
  created_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create index goals_user_status_idx on public.goals (user_id, status);
create index schedules_user_start_idx on public.schedules (user_id, starts_at);
create index tasks_user_due_idx on public.tasks (user_id, due_at);
create index habits_user_active_idx on public.habits (user_id, is_active);
create index habit_logs_user_date_idx on public.habit_logs (user_id, log_date);
create index learning_paths_user_active_idx on public.learning_paths (user_id, is_active);
create index learning_progress_user_status_idx on public.learning_progress (user_id, status);
create index projects_user_status_idx on public.projects (user_id, status);
create index project_milestones_user_due_idx on public.project_milestones (user_id, due_date);
create index focus_sessions_user_start_idx on public.focus_sessions (user_id, started_at);
create index devices_user_created_idx on public.devices (user_id, created_at);
create index health_records_user_type_time_idx on public.health_records (user_id, record_type, recorded_at);
create index expenses_user_spent_idx on public.expenses (user_id, spent_at);
create index budgets_user_period_idx on public.budgets (user_id, period_start, period_end);
create index agent_conversations_user_updated_idx on public.agent_conversations (user_id, updated_at);
create index agent_recommendations_user_status_idx on public.agent_recommendations (user_id, status);
create index agent_actions_user_status_idx on public.agent_actions (user_id, status);
create index weekly_reports_user_period_idx on public.weekly_reports (user_id, period_start, period_end);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  table_name text;
  owner_column text;
  tables_with_user_id text[] := array[
    'goals', 'schedules', 'tasks', 'habits', 'habit_logs', 'learning_paths',
    'learning_progress', 'projects', 'project_milestones', 'focus_sessions',
    'devices', 'tracking_permissions', 'daily_summaries', 'health_records',
    'expenses', 'budgets', 'github_connections', 'agent_conversations',
    'agent_recommendations', 'agent_actions', 'weekly_reports'
  ];
  tables_with_updated_at text[] := array[
    'profiles', 'goals', 'schedules', 'tasks', 'habits', 'learning_paths',
    'learning_progress', 'projects', 'tracking_permissions', 'agent_conversations',
    'agent_recommendations', 'agent_actions'
  ];
begin
  foreach table_name in array array_append(tables_with_user_id, 'profiles')
  loop
    owner_column := case when table_name = 'profiles' then 'id' else 'user_id' end;
    execute format('alter table public.%I enable row level security', table_name);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = %I) with check ((select auth.uid()) = %I)',
      table_name || '_owner_access',
      table_name,
      owner_column,
      owner_column
    );
    execute format('revoke all on public.%I from anon', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
  end loop;

  foreach table_name in array tables_with_updated_at
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      table_name || '_set_updated_at',
      table_name
    );
  end loop;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
