import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

// PostgreSQL éphémère. Seules les tables système Supabase et la résolution
// du sub du JWT sont simulées ; les triggers, grants et RLS sont ceux du projet.
test('workflow PostgreSQL : décisions, soumissions et journal atomique', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table auth.users (id uuid primary key,email text,raw_user_meta_data jsonb,encrypted_password text, raw_app_meta_data jsonb);
      create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users(id));
      create schema storage; create table storage.buckets (
        id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text);
    `)
    const schema = readFileSync(new URL('../../supabase-schema.sql', import.meta.url), 'utf8')
    // Installer la version texte, puis migrer une facture réellement référencée.
    const legacy = schema.slice(0, schema.indexOf('-- Même conversion déterministe'))
    await db.exec(legacy)
    await db.exec("insert into invoices(id,number,client_snapshot,date) values ('ancienne-facture','LEGACY','{}',current_date)")
    await db.exec(schema)
    const { businessId } = await import('../db/businessIds.ts')
    const migrated = await db.query<{ id: string }>("select id from invoices where number='LEGACY'")
    assert.equal(migrated.rows[0].id, await businessId('ancienne-facture'))
    await db.exec("delete from invoices where number='LEGACY'")
    await db.exec(schema)
    for (const migration of [
      '20261213009300_initial_password_change.sql',
      '20261213009400_temporary_password_reset.sql',
      '20261215009500_invoice_ready_to_print.sql',
      '20261215009600_lock_pending_invoice_edits.sql',
      '20261218009900_uuid_payments.sql',
      '20261219009500_payment_receipts.sql',
      '20261219010000_guard_payment_corrections.sql',
      '20261219010100_immediate_approval.sql',
      '20261219010200_lock_approved_documents.sql',
      '20261219010300_submission_and_document_edits.sql',
      '20261219010400_invoice_cancellation.sql',
    ]) {
      const path = new URL(`../../supabase/migrations/${migration}`, import.meta.url)
      await db.exec(readFileSync(path, 'utf8'))
    }
    // Ticket 83 : les Edge Functions lisent et mettent à jour les factures
    // avec service_role ; sans GRANT, PostgREST répond 42501 (PDF signé, email).
    await db.exec('set role service_role')
    const readable = await db.query<{ n: number }>('select count(*)::int as n from public.invoices')
    assert.equal(readable.rows[0].n, 0)
    await db.exec('update public.invoices set status = status')
    await db.exec('reset role')
    const secretary = '00000000-0000-4000-8000-000000000001'
    const admin = '00000000-0000-4000-8000-000000000002'
    await db.query("insert into auth.users(id,email) values ($1,'sec@example.test'),($2,'admin@example.test')", [secretary, admin])
    // Ticket 66 : le trigger crée les profils désactivés (anti auto-inscription) ;
    // `create-user` les réactive, ce que rejoue le fixture.
    await db.query('update public.profiles set disabled = false')
    await db.query("update public.profiles set role='admin' where id=$1", [admin])
    await db.exec('set role authenticated')
    const login = (id: string, aal = id === admin ? 'aal2' : 'aal1') => db.query(
      "select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)",
      [id, JSON.stringify({ aal })],
    )
    const transition = (status: string) => db.query(`update invoices set status=$1,
      sent_at=case when $1='sent' then now() else sent_at end,
      sent_by=case when $1='sent' then auth.uid()::text else sent_by end,
      sent_channel=case when $1='sent' then 'download' else sent_channel end
      where id='10000000-0000-4000-8000-000000000000' returning status`, [status])
    const denied = (operation: Promise<unknown>) => assert.rejects(operation, {code: '42501'})
    await db.exec('reset role')
    await db.query('update public.profiles set must_change_password = true where id = $1', [secretary])
    await db.exec('set role authenticated')
    await login(secretary)
    await denied(db.exec("insert into invoices(id,number,client_snapshot,date) values ('10000000-0000-4000-8000-000000000001','TEST-B','{}',current_date)"))
    await db.exec('reset role')
    await db.query("update auth.users set encrypted_password = 'nouveau-hachage-de-recette' where id = $1", [secretary])
    await db.exec('set role authenticated')
    assert.equal((await db.query<{ must_change_password: boolean }>('select must_change_password from public.profiles')).rows[0].must_change_password, false)
    await login(secretary)
    await db.exec("insert into invoices(id,number,client_snapshot,date,total) values ('10000000-0000-4000-8000-000000000000','TEST','{}',current_date,30000)")
    await db.exec("insert into invoices(id,number,client_snapshot,date,document_type,status) values ('10000000-0000-4000-8000-000000000002','TEST-PRO','{}',current_date,'proforma','ready')")
    assert.deepEqual(
      (await db.query("select status, approval_requested_at from invoices where id='10000000-0000-4000-8000-000000000002'")).rows,
      [{status: 'ready', approval_requested_at: null}],
    )
    await denied(db.query("update invoices set notes='Modification non autorisée' where id='10000000-0000-4000-8000-000000000002'"))
    await denied(db.query("update invoices set status='pending_approval', total=1 where id='10000000-0000-4000-8000-000000000002'"))
    await db.query("update invoices set status='pending_approval' where id='10000000-0000-4000-8000-000000000002'")
    await db.exec("insert into invoices(id,number,client_snapshot,date,due_date) values ('10000000-0000-4000-8000-000000000003','TEST-R','{}',current_date,current_date+5)")
    await db.query("insert into reminder_reads(user_id,invoice_id,offset_days) values ($1,'10000000-0000-4000-8000-000000000003',-1)", [secretary])
    await denied(db.query("insert into reminder_reads(user_id,invoice_id,offset_days) values ($1,'10000000-0000-4000-8000-000000000003',-1)", [admin]))
    assert.equal((await db.query("select * from reminder_reads")).rows.length, 1)
    await login(admin)
    assert.equal((await db.query("select * from reminder_reads")).rows.length, 0)
    await login(secretary)
    await db.exec("insert into invoices(id,number,client_snapshot,date,due_date) values ('10000000-0000-4000-8000-000000000004','TEST-PUSH','{}',current_date,(now() at time zone 'Africa/Bangui')::date-1)")
    const subscriptions = await db.query<{id:string}>("insert into push_subscriptions(user_id,endpoint,keys) values ($1,'https://example.invalid/test','{\"auth\":\"test\",\"p256dh\":\"test\"}') returning id", [secretary])
    await login(admin)
    assert.equal((await db.query('select id from push_subscriptions')).rows.length, 0)
    await denied(db.query("select public.prepare_push_reminders('10000000-0000-4000-8000-000000000004')"))
    await db.exec('reset role; set role service_role')
    await db.query("select public.prepare_push_reminders('10000000-0000-4000-8000-000000000004')")
    const claim = () => db.query<{offset_days:number;due_date:string}>("select offset_days,due_date::text from public.claim_push_reminders('10000000-0000-4000-8000-000000000004')")
    const jobs = (await claim()).rows
    assert.equal(jobs.length, 1)
    assert.equal(jobs[0].offset_days, 1)
    assert.equal((await claim()).rows.length, 0)
    await db.query("select public.finish_push_reminder('10000000-0000-4000-8000-000000000004',$1,1,$2)", [jobs[0].due_date,subscriptions.rows[0].id])
    await db.query("select public.prepare_push_reminders('10000000-0000-4000-8000-000000000004')")
    assert.equal((await claim()).rows.length, 0)
    await db.exec('reset role; set role authenticated')
    await login(secretary)
    const sent = await db.query<{reminders_sent:{offset:number;channel:string;sentAt:string}[]}>("select reminders_sent from invoices where id='10000000-0000-4000-8000-000000000004'")
    assert.equal(sent.rows[0].reminders_sent.length, 1)
    assert.equal(sent.rows[0].reminders_sent[0].channel, 'push')
    assert.equal(sent.rows[0].reminders_sent[0].offset, 1)
    assert.ok(sent.rows[0].reminders_sent[0].sentAt)
    const removed = await db.query('delete from push_subscriptions where id=$1 returning id', [subscriptions.rows[0].id])
    assert.equal(removed.rows.length, 1)
    assert.equal((await db.query('select id from push_subscriptions')).rows.length, 0)
    const settings = () => db.query("select reminders_enabled, reminder_offsets from invoices where id='10000000-0000-4000-8000-000000000003'")
    assert.deepEqual((await settings()).rows, [{ reminders_enabled: true, reminder_offsets: [-2,-1,1,2] }])
    await db.exec("update invoices set reminders_enabled=false, reminder_offsets='[-1,2]' where id='10000000-0000-4000-8000-000000000003'")
    assert.deepEqual((await settings()).rows, [{ reminders_enabled: false, reminder_offsets: [-1,2] }])
    for (const status of ['approved', 'rejected', 'sent', 'paid']) {
      await assert.rejects(transition(status), {code: '42501', message: /permission denied/i})
    }
    await login(admin)
    await denied(transition('sent'))
    await denied(transition('approved'))
    await login(secretary)
    await transition('ready')
    await denied(transition('sent'))
    await transition('pending_approval')
    await denied(transition('approved'))
    await login(admin, 'aal1')
    assert.equal((await transition('approved')).rows.length, 0)
    await denied(db.query("insert into invoice_history(invoice_id,action) values ('10000000-0000-4000-8000-000000000000','status_changed')"))
    await login(admin)
    await denied(db.query("update invoices set notes='Modification pendant examen' where id='10000000-0000-4000-8000-000000000000'"))
    await denied(db.query("update invoices set status='approved', total=1 where id='10000000-0000-4000-8000-000000000000'"))
    await denied(db.query("update invoices set client_snapshot = '{\"name\":\"Client modifié\"}' where id='10000000-0000-4000-8000-000000000000'"))
    await transition('approved')
    await login(secretary)
    await denied(transition('sent'))
    await login(admin)
    await transition('sent')
    await transition('sent')
    await denied(db.query("update invoices set notes='Modification interdite' where id='10000000-0000-4000-8000-000000000000'"))
    await denied(db.query("delete from invoice_history where action='status_changed' returning id"))
    await denied(db.query("update invoice_history set action='updated' where action='status_changed' returning id"))
    const log = await db.query(`select changes->'status'->>'before' as before,
      changes->'status'->>'after' as after,user_email from invoice_history where invoice_id='10000000-0000-4000-8000-000000000000' order by id`)
    assert.deepEqual(log.rows, [
      {before: 'draft', after: 'ready', user_email: 'sec@example.test'},
      {before: 'ready', after: 'pending_approval', user_email: 'sec@example.test'},
      {before: 'pending_approval', after: 'approved', user_email: 'admin@example.test'},
      {before: 'approved', after: 'sent', user_email: 'admin@example.test'},
    ])
    await login(secretary)
    const payment = await db.query<{id:string}>("insert into payments(invoice_id,amount,date,payment_method,user_id) values ('10000000-0000-4000-8000-000000000000',30000,now(),'Espèces',$1) returning id", [secretary])
    const afterPayment = () => db.query("select status from invoices where id='10000000-0000-4000-8000-000000000000'")
    assert.deepEqual((await afterPayment()).rows, [{status:'paid'}])
    await denied(db.query('select public.get_or_create_payment_receipt_number($1)',[payment.rows[0].id]))
    await db.exec('reset role; set role service_role')
    const allocatedNumber = await db.query<{get_or_create_payment_receipt_number:string}>('select public.get_or_create_payment_receipt_number($1)',[payment.rows[0].id])
    const repeatedNumber = await db.query<{get_or_create_payment_receipt_number:string}>('select public.get_or_create_payment_receipt_number($1)',[payment.rows[0].id])
    assert.match(allocatedNumber.rows[0].get_or_create_payment_receipt_number, /^REC-\d{4}-0001$/)
    assert.deepEqual(repeatedNumber.rows, allocatedNumber.rows)
    await db.exec('reset role; set role authenticated')
    await login(secretary)
    await denied(db.query('update payments set amount=500000 where id=$1',[payment.rows[0].id]))
    await denied(db.query('update payments set deleted_at=now() where id=$1',[payment.rows[0].id]))
    assert.deepEqual((await db.query('delete from payments where id=$1 returning id',[payment.rows[0].id])).rows, [])
    await login(admin)
    const cancel = (email: string) => db.query(`update invoices set status='cancelled',
      cancelled_at=now(), cancelled_by=$1, cancellation_reason='Erreur de facturation'
      where id='10000000-0000-4000-8000-000000000000' returning status`, [email])
    await denied(cancel('admin@example.test'))
    await login(secretary)
    const partialPayment = await db.query<{id: string}>(`insert into payments(invoice_id,amount,date,payment_method,user_id)
      values ('10000000-0000-4000-8000-000000000000',1,now(),'Espèces',$1) returning id`, [secretary])
    await login(admin)
    await db.query('update payments set deleted_at=now() where id=$1',[payment.rows[0].id])
    assert.deepEqual((await afterPayment()).rows, [{status:'partial'}])
    await denied(cancel('admin@example.test'))
    await db.query('update payments set deleted_at=now() where id=$1', [partialPayment.rows[0].id])
    assert.deepEqual((await afterPayment()).rows, [{status:'sent'}])
    assert.equal((await db.query<{deleted:boolean}>('select deleted_at is not null as deleted from payments where id=$1',[payment.rows[0].id])).rows[0].deleted, true)
    await db.exec("reset role; update profiles set role='superadmin' where role='admin'; set role authenticated")
    await denied(transition('draft'))
    await login(secretary)
    assert.deepEqual((await cancel('sec@example.test')).rows, [{status: 'cancelled'}])
    const insertHistory = `insert into invoice_history(entry_id,invoice_id,action,user_id,user_email)
      values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000000',
        'updated',$1,'sec@example.test')`
    await denied(db.query(insertHistory + ' on conflict (entry_id) do nothing', [secretary]))
    await db.query(insertHistory, [secretary])
    await assert.rejects(db.query(insertHistory, [secretary]), {
      code: '23505', constraint: 'invoice_history_entry_id_key',
    })
    await login(admin)
    const cancellation = await db.query("select user_id, changes->>'reason' as reason from invoice_history where action='cancelled'")
    assert.deepEqual(cancellation.rows, [{user_id: secretary, reason: 'Erreur de facturation'}])
    const secondDocument = '10000000-0000-4000-8000-000000000098'
    await denied(db.query(`insert into invoices(id,number,client_snapshot,date,status,approved_by,approved_at)
      values ($1,'TEST-98','{}',current_date,'approved',auth.uid()::text,now())`, [secondDocument]))
    await db.query(`insert into invoices(id,number,client_snapshot,date,status,document_type,payment_method)
      values ($1,'TEST-98','{}',current_date,'ready','proforma','Virement')`, [secondDocument])
    assert.deepEqual((await db.query('select payment_method from invoices where id=$1', [secondDocument])).rows, [{payment_method: null}])
    await denied(db.query("update invoices set notes='Modification interdite' where id=$1", [secondDocument]))
    await denied(db.query("update invoices set deleted_at=now() where id=$1", [secondDocument]))
    await db.query("update invoices set status='pending_approval' where id=$1", [secondDocument])
    await db.query("update invoices set status='rejected',rejection_reason='À corriger' where id=$1", [secondDocument])
    await login(secretary)
    assert.deepEqual((await db.query("update invoices set notes='Correction',status='ready' where id=$1 returning status", [secondDocument])).rows, [{status: 'ready'}])
    await db.query("update invoices set status='pending_approval' where id=$1", [secondDocument])
    await login(admin)
    await db.query("update invoices set status='approved',approved_by=auth.uid()::text,approved_at=now() where id=$1", [secondDocument])
    await denied(db.query("update invoices set status='cancelled', cancelled_at=now(), cancelled_by='admin@example.test', cancellation_reason='Trop court', notes='Modification interdite' where id=$1", [secondDocument]))
    const adminCancellation = await db.query(`update invoices set status='cancelled', cancelled_at=now(),
      cancelled_by='admin@example.test', cancellation_reason='Erreur de facturation'
      where id=$1 returning status, cancelled_by`, [secondDocument])
    assert.deepEqual(adminCancellation.rows, [{status: 'cancelled', cancelled_by: 'admin@example.test'}])

    await login(secretary)
    for (const initial of ['draft', 'ready', 'pending_approval']) {
      const { rows: [document] } = await db.query<{id: string}>(`insert into invoices(id,number,client_snapshot,date,status)
        values (gen_random_uuid(),$1,'{}',current_date,$2) returning id`, [`TEST-CANCEL-${initial}`, initial === 'draft' ? 'draft' : 'ready'])
      if (initial === 'pending_approval') {
        await db.query("update invoices set status='pending_approval' where id=$1", [document.id])
      }
      const result = await db.query(`update invoices set status='cancelled', cancelled_at=now(),
        cancelled_by='sec@example.test', cancellation_reason='Document à remplacer' where id=$1 returning status`, [document.id])
      assert.deepEqual(result.rows, [{status: 'cancelled'}])
    }
    await login(admin)

    // Ticket 70 : le reset superadmin reste la seule voie de purge du journal.
    await denied(db.exec('select public.reset_demo_database()'))
    const remaining = await db.query<{ count: number }>(
      'select count(*)::int as count from invoice_history',
    )
    assert.ok(remaining.rows[0].count > 0)

    // Le client ne peut pas écrire dans security_events ; le service_role oui,
    // mais la table reste immuable après insertion.
    await denied(db.query("insert into security_events(event_type) values ('test')"))
    await db.exec('set role service_role')
    await db.query("insert into security_events(event_type) values ('test')")
    await denied(db.query('delete from security_events'))

    await db.exec('reset role')
    const oldSession = '00000000-0000-4000-8000-000000000010'
    const newSession = '00000000-0000-4000-8000-000000000011'
    await db.query('insert into auth.sessions values ($1,$2)', [oldSession, secretary])
    const resetMetadata = (actor: string, target: string) => db.query(
      "update auth.users set raw_app_meta_data = jsonb_build_object('factura_password_reset',jsonb_build_object('id',gen_random_uuid(),'actor_id',$1::text)) where id=$2",
      [actor, target],
    )
    await denied(resetMetadata(admin, admin))
    await denied(resetMetadata(secretary, admin))
    await db.transaction(async (tx) => {
      await tx.query("update auth.users set encrypted_password = 'hachage-temporaire' where id = $1", [secretary])
      await tx.query(
        "update auth.users set raw_app_meta_data = jsonb_build_object('factura_password_reset',jsonb_build_object('id',gen_random_uuid(),'actor_id',$1::text)) where id=$2",
        [admin, secretary],
      )
    })
    assert.equal((await db.query('select id from auth.sessions where id=$1', [oldSession])).rows.length, 0)
    await db.query('insert into auth.sessions values ($1,$2)', [newSession, secretary])
    const setSession = (sessionId: string) => db.query(
      "select set_config('request.jwt.claims',$1,false)",
      [JSON.stringify({ aal: 'aal1', session_id: sessionId })],
    )
    const staffAccess = async () =>
      (await db.query<{ allowed: boolean }>('select public.is_active_staff() as allowed')).rows[0].allowed
    await db.exec('set role authenticated')
    await login(secretary)
    await setSession(newSession)
    assert.equal((await db.query<{ must_change_password: boolean }>('select must_change_password from profiles')).rows[0].must_change_password, true)
    assert.equal(await staffAccess(), false)
    await db.exec('reset role')
    await db.query("update auth.users set encrypted_password = 'hachage-final' where id = $1", [secretary])
    await db.exec('set role authenticated')
    assert.equal(await staffAccess(), true)
    await setSession(oldSession)
    assert.equal(await staffAccess(), false)
    assert.equal((await db.query('select id from profiles')).rows.length, 0)
  } finally {
    await db.close()
  }
})
