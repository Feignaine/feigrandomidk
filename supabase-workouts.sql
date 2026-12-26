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
