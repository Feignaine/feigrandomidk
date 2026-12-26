-- FEIG Hunter System: safe public leaderboard & guild feed RPCs.
-- Run this once in Supabase SQL Editor.
-- Only exposes non-sensitive summary fields (no emails, no user_ids, no plain-text notes).

create or replace function public.get_leaderboard()
returns table (
  hunter_name text,
  xp_total integer,
  updated_at timestamptz,
  sessions_7d bigint,
  minutes_7d bigint,
  is_me boolean
)
language sql
security definer
set search_path = public
as $$
  select
    p.hunter_name,
    p.xp_total,
    p.updated_at,
    coalesce(w.sessions_7d, 0) as sessions_7d,
    coalesce(w.minutes_7d, 0) as minutes_7d,
    (p.user_id = auth.uid()) as is_me
  from public.hunter_profiles p
  left join (
    select
      user_id,
      count(*)::bigint as sessions_7d,
      coalesce(sum(duration_minutes), 0)::bigint as minutes_7d
    from public.workout_logs
    where performed_at >= now() - interval '7 days'
    group by user_id
  ) w on w.user_id = p.user_id
  order by p.xp_total desc, p.updated_at desc
  limit 50;
$$;

create or replace function public.get_community_feed()
returns table (
  hunter_name text,
  activity_type text,
  duration_minutes integer,
  performed_at timestamptz,
  title text,
  volume_kg integer,
  sets_count integer,
  pr_count integer,
  is_me boolean
)
language sql
security definer
set search_path = public
as $$
  select
    p.hunter_name,
    w.activity_type,
    w.duration_minutes,
    w.performed_at,
    case
      when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,' then
        coalesce((w.notes::jsonb)->>'t', initcap(w.activity_type))
      else initcap(w.activity_type)
    end as title,
    case
      when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,' then
        coalesce(((w.notes::jsonb)->>'vol')::integer, 0)
      else 0
    end as volume_kg,
    case
      when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,' then
        coalesce(((w.notes::jsonb)->>'sc')::integer, 0)
      else 0
    end as sets_count,
    case
      when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,' then
        coalesce(jsonb_array_length((w.notes::jsonb)->'prs'), 0)
      else 0
    end as pr_count,
    (w.user_id = auth.uid()) as is_me
  from public.workout_logs w
  join public.hunter_profiles p on p.user_id = w.user_id
  order by w.performed_at desc
  limit 30;
$$;

revoke all on function public.get_leaderboard() from anon;
revoke all on function public.get_community_feed() from anon;
grant execute on function public.get_leaderboard() to authenticated;
grant execute on function public.get_community_feed() to authenticated;
