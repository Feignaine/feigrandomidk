-- FEIG Hunter System: Guild v2 (Reactions, Weekly Boss Raid, Public Hunter Profile, Delete Own Workout)
-- Safe & idempotent: run once in Supabase SQL Editor.

-- 1. Allow users to delete their own workout logs
grant delete on table public.workout_logs to authenticated;
drop policy if exists workout_logs_delete_own on public.workout_logs;
create policy workout_logs_delete_own
  on public.workout_logs for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 2. Reactions ("Fist Bump / Respect") table
create table if not exists public.workout_reactions (
  workout_id uuid not null references public.workout_logs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workout_id, user_id)
);

alter table public.workout_reactions enable row level security;
revoke all on table public.workout_reactions from anon;
grant select, insert, delete on table public.workout_reactions to authenticated;

drop policy if exists reactions_read_all on public.workout_reactions;
create policy reactions_read_all
  on public.workout_reactions for select to authenticated
  using (true);

drop policy if exists reactions_insert_own on public.workout_reactions;
create policy reactions_insert_own
  on public.workout_reactions for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists reactions_delete_own on public.workout_reactions;
create policy reactions_delete_own
  on public.workout_reactions for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 3. Toggle reaction RPC
create or replace function public.toggle_reaction(p_workout_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_reacted boolean;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if exists (select 1 from public.workout_reactions where workout_id = p_workout_id and user_id = v_uid) then
    delete from public.workout_reactions where workout_id = p_workout_id and user_id = v_uid;
    v_reacted := false;
  else
    insert into public.workout_reactions (workout_id, user_id) values (p_workout_id, v_uid)
    on conflict do nothing;
    v_reacted := true;
  end if;

  select count(*)::integer into v_count from public.workout_reactions where workout_id = p_workout_id;
  return jsonb_build_object('reacted', v_reacted, 'count', v_count);
end;
$$;

-- 4. Updated community feed RPC (drop first because return signature adds workout_id + reactions)
drop function if exists public.get_community_feed();
create or replace function public.get_community_feed()
returns table (
  workout_id uuid,
  hunter_name text,
  activity_type text,
  duration_minutes integer,
  performed_at timestamptz,
  title text,
  volume_kg integer,
  sets_count integer,
  pr_count integer,
  reaction_count integer,
  reacted_by_me boolean,
  is_me boolean
)
language sql
security definer
set search_path = public
as $$
  select
    w.id as workout_id,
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
    coalesce(r.cnt, 0)::integer as reaction_count,
    exists (
      select 1 from public.workout_reactions r2
      where r2.workout_id = w.id and r2.user_id = auth.uid()
    ) as reacted_by_me,
    (w.user_id = auth.uid()) as is_me
  from public.workout_logs w
  join public.hunter_profiles p on p.user_id = w.user_id
  left join (
    select workout_id, count(*)::integer as cnt
    from public.workout_reactions
    group by workout_id
  ) r on r.workout_id = w.id
  order by w.performed_at desc
  limit 30;
$$;

-- 5. Weekly Guild Boss Raid RPC (last 7 days combined damage = volume_kg + duration*20)
create or replace function public.get_guild_boss()
returns jsonb
language sql
security definer
set search_path = public
as $$
  with week_dmg as (
    select
      p.hunter_name,
      sum(
        case
          when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,' then
            greatest(coalesce(((w.notes::jsonb)->>'vol')::integer, 0), w.duration_minutes * 20)
          else w.duration_minutes * 20
        end
      )::bigint as damage,
      count(*)::integer as sessions
    from public.workout_logs w
    join public.hunter_profiles p on p.user_id = w.user_id
    where w.performed_at >= now() - interval '7 days'
    group by p.hunter_name
  )
  select jsonb_build_object(
    'total_damage', coalesce((select sum(damage) from week_dmg), 0),
    'total_sessions', coalesce((select sum(sessions) from week_dmg), 0),
    'contributors', coalesce((
      select jsonb_agg(jsonb_build_object('hunter_name', hunter_name, 'damage', damage, 'sessions', sessions) order by damage desc)
      from (select * from week_dmg order by damage desc limit 5) t
    ), '[]'::jsonb)
  );
$$;

-- 6. Public Hunter Profile RPC (by hunter_name, no email/user_id)
create or replace function public.get_hunter_public_profile(p_hunter_name text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  with target as (
    select user_id, hunter_name, xp_total, updated_at
    from public.hunter_profiles
    where lower(hunter_name) = lower(p_hunter_name)
    limit 1
  ),
  agg as (
    select
      count(*)::integer as total_sessions,
      coalesce(sum(w.duration_minutes), 0)::integer as total_minutes,
      coalesce(sum(case when w.performed_at >= now() - interval '7 days' then 1 else 0 end), 0)::integer as sessions_7d,
      coalesce(sum(
        case when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,'
          then coalesce(((w.notes::jsonb)->>'vol')::integer, 0) else 0 end
      ), 0)::bigint as total_volume,
      coalesce(sum(
        case when w.notes is not null and left(ltrim(w.notes), 7) = '{"v":1,'
          then coalesce(jsonb_array_length((w.notes::jsonb)->'prs'), 0) else 0 end
      ), 0)::integer as total_prs
    from public.workout_logs w
    join target t on t.user_id = w.user_id
  )
  select jsonb_build_object(
    'hunter_name', t.hunter_name,
    'xp_total', t.xp_total,
    'updated_at', t.updated_at,
    'total_sessions', a.total_sessions,
    'total_minutes', a.total_minutes,
    'sessions_7d', a.sessions_7d,
    'total_volume', a.total_volume,
    'total_prs', a.total_prs
  )
  from target t, agg a;
$$;

revoke all on function public.toggle_reaction(uuid) from anon;
revoke all on function public.get_community_feed() from anon;
revoke all on function public.get_guild_boss() from anon;
revoke all on function public.get_hunter_public_profile(text) from anon;

grant execute on function public.toggle_reaction(uuid) to authenticated;
grant execute on function public.get_community_feed() to authenticated;
grant execute on function public.get_guild_boss() to authenticated;
grant execute on function public.get_hunter_public_profile(text) to authenticated;
