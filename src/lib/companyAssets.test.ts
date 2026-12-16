import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

test('bucket company-assets : privé, inaccessible à tout rôle authenticated (ticket 81)', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, encrypted_password text, raw_app_meta_data jsonb);
      create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users(id));
      create schema storage;
      grant usage on schema storage to authenticated, service_role;
      create table storage.buckets (
        id text primary key, name text, public boolean, file_size_limit bigint,
        allowed_mime_types text[]
      );
      create table storage.objects (
        id bigserial primary key, bucket_id text, name text
      );
      alter table storage.objects enable row level security;
      grant select, insert, update, delete on storage.objects to authenticated, service_role;
      grant usage, select on sequence storage.objects_id_seq to authenticated, service_role;
    `)

    const schema = readFileSync(
      new URL('../../supabase-schema.sql', import.meta.url),
      'utf8',
    )
    await db.exec(schema)

    const bucket = await db.query(
      `select public, file_size_limit, allowed_mime_types
       from storage.buckets where id = 'company-assets'`,
    )
    assert.deepEqual(bucket.rows, [
      {
        public: false,
        file_size_limit: 1048576,
        allowed_mime_types: ['image/png'],
      },
    ])

    // Ticket 81 : aucune policy d'accès pour les rôles authentifiés.
    const policies = await db.query(
      `select policyname from pg_policies
       where schemaname = 'storage' and tablename = 'objects'
         and policyname like 'company_assets%'`,
    )
    assert.deepEqual(policies.rows, [])

    const secretary = '00000000-0000-4000-8000-000000000011'
    const admin = '00000000-0000-4000-8000-000000000012'
    const superadmin = '00000000-0000-4000-8000-000000000013'
    await db.query(
      `insert into auth.users (id, email)
       values ($1, 'secretaire@example.test'),
              ($2, 'admin@example.test'),
              ($3, 'superadmin@example.test')`,
      [secretary, admin, superadmin],
    )
    // Ticket 66 : les profils créés par le trigger sont désactivés par défaut,
    // `create-user` (superadmin) les réactive explicitement.
    await db.query(`update public.profiles set disabled = false`)
    await db.query(
      `update public.profiles set role = 'admin' where id = $1`,
      [admin],
    )
    await db.query(
      `update public.profiles set role = 'superadmin' where id = $1`,
      [superadmin],
    )
    await db.query(
      `insert into storage.objects (bucket_id, name)
       values ('company-assets', 'signature.png'),
              ('company-assets', 'cachet.png')`,
    )

    await db.exec('set role authenticated')
    const login = (id: string) =>
      db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
    const visible = async () =>
      (
        await db.query(
          `select name from storage.objects
           where bucket_id = 'company-assets' order by name`,
        )
      ).rows

    // Aucun rôle, même admin ou superadmin, ne voit ni ne lit les fichiers :
    // le téléchargement direct répond 403 côté Storage.
    for (const id of [secretary, admin, superadmin]) {
      await login(id)
      assert.deepEqual(await visible(), [])
      await assert.rejects(
        db.query(
          `insert into storage.objects (bucket_id, name)
           values ('company-assets', 'ajout.png')`,
        ),
        { code: '42501' },
      )
      assert.equal(
        (
          await db.query(
            `update storage.objects set name = 'renomme.png'
             where name = 'signature.png' returning id`,
          )
        ).rows.length,
        0,
      )
      assert.equal(
        (
          await db.query(
            `delete from storage.objects where name = 'signature.png' returning id`,
          )
        ).rows.length,
        0,
      )
    }

    // Seul le serveur (service_role, hors RLS) accède au bucket.
    await db.exec('set role service_role')
    assert.deepEqual(
      (await visible()).map((row) => (row as { name: string }).name),
      ['cachet.png', 'signature.png'],
    )
    assert.equal(
      (
        await db.query(
          `insert into storage.objects (bucket_id, name)
           values ('company-assets', 'ajout.png') returning id`,
        )
      ).rows.length,
      1,
    )
  } finally {
    await db.close()
  }
})
