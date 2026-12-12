-- Le déploiement configure push_reminders_url et push_reminders_token dans Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('send-push-reminders-daily','0 4 * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_token')),
    body := '{}'::jsonb, timeout_milliseconds := 120000
  );
$job$);
