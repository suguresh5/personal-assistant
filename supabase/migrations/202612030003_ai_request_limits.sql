create table public.ai_request_limits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 1 check (request_count > 0)
);

alter table public.ai_request_limits enable row level security;
revoke all on public.ai_request_limits from public, anon, authenticated;
grant select, insert, update, delete on public.ai_request_limits to service_role;

create or replace function public.consume_ai_mentor_request(p_user_id uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with consumed as (
    insert into public.ai_request_limits (user_id, window_started_at, request_count)
    values (p_user_id, now(), 1)
    on conflict (user_id) do update
      set window_started_at = case
        when public.ai_request_limits.window_started_at <= now() - interval '15 minutes'
          then now()
        else public.ai_request_limits.window_started_at
      end,
      request_count = case
        when public.ai_request_limits.window_started_at <= now() - interval '15 minutes'
          then 1
        else public.ai_request_limits.request_count + 1
      end
      where public.ai_request_limits.window_started_at <= now() - interval '15 minutes'
        or public.ai_request_limits.request_count < 5
    returning 1
  )
  select exists (select 1 from consumed);
$$;

revoke all on function public.consume_ai_mentor_request(uuid) from public, anon, authenticated;
grant execute on function public.consume_ai_mentor_request(uuid) to service_role;
