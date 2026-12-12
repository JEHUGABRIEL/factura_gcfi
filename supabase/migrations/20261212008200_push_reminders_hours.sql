-- Ticket 83 : les rappels push partent désormais à 9h00 et 18h00
-- (Africa/Bangui, UTC+1), soit 08:00 et 17:00 UTC, au lieu de 5h00.
-- La replanification est idempotente : le job est supprimé s'il existe,
-- puis recréé avec la nouvelle expression.
select cron.unschedule('send-push-reminders-daily')
where exists (select 1 from cron.job where jobname = 'send-push-reminders-daily');

select cron.schedule('send-push-reminders-daily','0 8,17 * * *',$job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='push_reminders_token')),
    body := '{}'::jsonb, timeout_milliseconds := 120000
  );
$job$);
