import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

test('connexion : compteur atomique par email et contrôle des nouvelles sessions', async () => {
  const db = new PGlite()
  const email = 'equipe@example.test'
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role supabase_auth_admin;')
    const migration = readFileSync(new URL('../../supabase/migrations/20261216009700_password_login_limits.sql', import.meta.url), 'utf8')
    await db.exec(migration)
    const begin = async (identifier: string) => (await db.query<{ value: { attempt_id?: string; retry_after?: number } }>(
      'select public.begin_password_login($1) as value', [identifier],
    )).rows[0].value
    const finish = async (identifier: string, attemptId: string | undefined, outcome: string) => (await db.query<{ value: number | null }>(
      'select public.finish_password_login($1, $2, $3) as value', [identifier, attemptId, outcome],
    )).rows[0].value
    const claims = { email }
    const check = async (authentication_method: string) => (await db.query<{ value: { claims?: typeof claims; error?: { http_code: number } } }>(
      'select public.check_password_login_lock($1::jsonb) as value', [JSON.stringify({ authentication_method, claims })],
    )).rows[0].value

    await db.exec('set role anon')
    await assert.rejects(begin(email), { code: '42501' })
    await assert.rejects(check('password'), { code: '42501' })
    await db.exec('reset role; set role service_role')
    const first = await begin(email)
    assert.ok(first.attempt_id)
    assert.ok((await begin(' EQUIPE@EXAMPLE.TEST ')).retry_after)
    assert.equal(await finish(email, first.attempt_id, 'unavailable'), 0)

    for (let i = 1; i <= 5; i += 1) {
      const attempt = await begin(email)
      assert.ok(attempt.attempt_id)
      assert.equal(await finish(email, attempt.attempt_id, 'invalid'), i === 5 ? 900 : 0)
    }
    const retry = await begin(' EQUIPE@EXAMPLE.TEST ')
    assert.ok(retry.retry_after && retry.retry_after > 890)
    assert.equal(retry.attempt_id, undefined)
    const other = await begin('autre@example.test')
    assert.ok(other.attempt_id)
    assert.equal(await finish('autre@example.test', other.attempt_id, 'success'), 0)

    await db.exec('reset role; set role supabase_auth_admin')
    assert.equal((await check('password')).error?.http_code, 429)
    assert.deepEqual((await check('token_refresh')).claims, claims)
    assert.deepEqual((await check('totp')).claims, claims)
    await db.exec('reset role')
    // Simule le passage du temps sans attendre quinze minutes.
    await db.exec(`update factura_auth.password_login_limits
      set blocked_until = clock_timestamp() - interval '1 second',
          failures = array[clock_timestamp() - interval '16 minutes']
      where blocked_until is not null`)
    assert.deepEqual((await check('password')).claims, claims)
    const retryAfterExpiry = await begin(email)
    assert.ok(retryAfterExpiry.attempt_id)
    assert.equal(await finish(email, retryAfterExpiry.attempt_id, 'invalid'), 0)
    const success = await begin(email)
    assert.equal(await finish(email, success.attempt_id, 'success'), 0)
    assert.equal(await finish(email, retryAfterExpiry.attempt_id, 'invalid'), null)
    const count = await db.query<{ count: number }>(
      'select cardinality(failures) as count from factura_auth.password_login_limits where identifier = factura_auth.login_identifier($1)', [email],
    )
    assert.equal(count.rows[0].count, 0)
  } finally {
    await db.close()
  }
})
