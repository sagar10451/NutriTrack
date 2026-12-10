-- Run after schema.sql. Device subscriptions are visible only to their owner.
create table if not exists public.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 1 and 2048),
  p256dh text not null check (char_length(p256dh) between 1 and 128),
  auth text not null check (char_length(auth) between 1 and 64),
  time_zone text not null check (char_length(time_zone) between 1 and 100),
  created_at timestamptz not null default now()
);

alter table public.web_push_subscriptions enable row level security;
revoke all on public.web_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.web_push_subscriptions to authenticated, service_role;
drop policy if exists "Manage own push subscriptions" on public.web_push_subscriptions;
create policy "Manage own push subscriptions"
  on public.web_push_subscriptions for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists web_push_subscriptions_user_id_idx on public.web_push_subscriptions (user_id);

-- One delivery per device and local minute, including repeated clock times at DST changes.
create table if not exists public.web_push_deliveries (
  subscription_id uuid not null references public.web_push_subscriptions (id) on delete cascade,
  local_minute text not null,
  created_at timestamptz not null default now(),
  primary key (subscription_id, local_minute)
);

alter table public.web_push_deliveries enable row level security;
revoke all on public.web_push_deliveries from anon, authenticated;
grant select, insert, delete on public.web_push_deliveries to service_role;

create or replace view public.web_push_targets
with (security_invoker = true) as
select subscription.id, subscription.endpoint, subscription.p256dh, subscription.auth,
  subscription.time_zone, subscription.created_at,
  account.payload #> '{reminderSettings,reminders}' as reminders,
  account.payload #> '{profile,importantDates}' as important_dates
from public.web_push_subscriptions subscription
join public.user_app_data account on account.user_id = subscription.user_id
where account.payload #> '{reminderSettings,enabled}' = 'true'::jsonb;

revoke all on public.web_push_targets from anon, authenticated;
grant select on public.user_app_data, public.web_push_targets to service_role;
