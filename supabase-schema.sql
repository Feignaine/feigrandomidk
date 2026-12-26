-- FEIG Hunter System: one cloud profile row per authenticated Supabase user.
create table if not exists public.hunter_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hunter_name text not null check (char_length(hunter_name) between 2 and 24),
  xp_total integer not null default 320 check (xp_total >= 320),
  completed jsonb not null default '[]'::jsonb check (jsonb_typeof(completed) = 'array'),
  quest_date date not null default (timezone('Asia/Jakarta', now())::date),
  updated_at timestamptz not null default now()
);

alter table public.hunter_profiles enable row level security;

revoke all on table public.hunter_profiles from anon;
grant select, insert, update on table public.hunter_profiles to authenticated;

drop policy if exists "Users can read their own hunter profile" on public.hunter_profiles;
create policy "Users can read their own hunter profile"
  on public.hunter_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own hunter profile" on public.hunter_profiles;
create policy "Users can create their own hunter profile"
  on public.hunter_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own hunter profile" on public.hunter_profiles;
create policy "Users can update their own hunter profile"
  on public.hunter_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists hunter_profiles_updated_at_idx
  on public.hunter_profiles (updated_at desc);

-- Workout history is separate from hunter quest XP.
create table if not exists public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_type text not null,
  duration_minutes integer not null check (duration_minutes between 1 and 600),
  notes text,
  performed_at timestamptz not null default now()
);

alter table public.workout_logs enable row level security;

revoke all on table public.workout_logs from anon;
grant select, insert on table public.workout_logs to authenticated;

drop policy if exists workout_logs_read_own on public.workout_logs;
create policy workout_logs_read_own
  on public.workout_logs for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists workout_logs_insert_own on public.workout_logs;
create policy workout_logs_insert_own
  on public.workout_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create index if not exists workout_logs_user_date_idx
  on public.workout_logs (user_id, performed_at desc);
