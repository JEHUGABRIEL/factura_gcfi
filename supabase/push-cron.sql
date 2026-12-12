-- Le déploiement configure push_reminders_url et push_reminders_token dans Vault.
-- Ticket 83 : les rappels partent à 9h00 et 18h00 (Africa/Bangui, UTC+1),
-- soit 08:00 et 17:00 UTC. `send-push-reminders` reste idempotent : le
-- deuxième passage de la journée n'envoie rien de plus.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('send-push-reminders-daily','0 8,17 * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_token')),
    body := '{}'::jsonb, timeout_milliseconds := 120000
  );
$job$);
