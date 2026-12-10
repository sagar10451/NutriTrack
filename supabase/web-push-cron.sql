-- Create web_push_project_url and web_push_cron_secret in Supabase Vault first.
-- Deploy send-web-reminders before running this file.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'nutritrack-send-web-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'web_push_project_url')
      || '/functions/v1/send-web-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name = 'web_push_cron_secret')
    ),
    timeout_milliseconds := 15000
  );
  $$
);

select cron.schedule(
  'nutritrack-prune-web-push-deliveries',
  '0 3 * * *',
  $$ delete from public.web_push_deliveries where created_at < now() - interval '7 days'; $$
);
