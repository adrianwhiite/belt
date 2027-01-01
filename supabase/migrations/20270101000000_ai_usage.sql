-- Belt: a tally of paid AI calls, so belt-ai can cap them per person and overall each day.
-- Rows are counted by use_ai() below and pruned after 3 days. Only the edge function touches it (with the service role). The app can't read or write it.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null, -- kept (unlinked) when an account is deleted, so deleting can't free up the daily cap
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_day on public.ai_usage (user_id, action, created_at desc);
create index if not exists ai_usage_day on public.ai_usage (action, created_at desc);
alter table public.ai_usage enable row level security;
-- no policies on purpose: with RLS on, signed-in and anonymous app users get nothing
revoke all on public.ai_usage from anon, authenticated;

-- Old rows are only useful for today's count; the function can call this (or you can schedule it) to keep the table small.
create or replace function public.prune_ai_usage() returns void
language sql security definer set search_path = '' as $$
  delete from public.ai_usage where created_at < now() - interval '3 days';
$$;
revoke all on function public.prune_ai_usage() from public, anon, authenticated;

-- Counts today's calls and writes this one down in a single step. The lock makes parallel calls for the same action line up,
-- so a burst can't all read the same count and slip past the caps. Returns 'ok', 'user' (their own cap) or 'global' (everyone's).
create or replace function public.use_ai(p_user uuid, p_action text, p_user_cap int, p_global_cap int) returns text
language plpgsql security definer set search_path = '' as $$
declare since timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc'; mine int; everyone int;
begin
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || p_action));
  select count(*) filter (where user_id = p_user), count(*) into mine, everyone
    from public.ai_usage where action = p_action and created_at >= since;
  if mine >= p_user_cap then return 'user'; end if;
  if everyone >= p_global_cap then return 'global'; end if;
  insert into public.ai_usage (user_id, action) values (p_user, p_action);
  return 'ok';
end $$;
revoke all on function public.use_ai(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.use_ai(uuid, text, int, int) to service_role;
