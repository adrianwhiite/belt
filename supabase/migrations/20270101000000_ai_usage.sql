-- Belt: a tally of paid AI calls, so belt-ai can cap them per person and overall each day.
-- Only the edge function touches it (with the service role). The app can't read or write it.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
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
