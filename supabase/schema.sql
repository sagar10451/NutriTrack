-- Single-row-per-account cloud snapshot for the personal NutriTrack app.
-- Run this in the Supabase SQL Editor before deploying the web client.
create table if not exists public.user_app_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_app_data enable row level security;

revoke all on public.user_app_data from anon;
grant select, insert, update on public.user_app_data to authenticated;

drop policy if exists "Read own NutriTrack data" on public.user_app_data;
create policy "Read own NutriTrack data"
  on public.user_app_data for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Insert own NutriTrack data" on public.user_app_data;
create policy "Insert own NutriTrack data"
  on public.user_app_data for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Update own NutriTrack data" on public.user_app_data;
create policy "Update own NutriTrack data"
  on public.user_app_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_app_data'
  ) then
    alter publication supabase_realtime add table public.user_app_data;
  end if;
end;
$$;
