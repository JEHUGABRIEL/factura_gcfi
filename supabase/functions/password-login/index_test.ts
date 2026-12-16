import assert from 'node:assert/strict'
import { handleRequest } from './handler.ts'

Deno.test('connexion : cinq échecs bloquent le même email dans un autre navigateur', async () => {
  const environment = {
    SUPABASE_URL: 'https://recette.invalid',
    SUPABASE_ANON_KEY: 'anon-test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test',
  }
  const previous = new Map(Object.keys(environment).map(key => [key, Deno.env.get(key)]))
  const originalFetch = globalThis.fetch
  const attempts = new Map<string, number>()
  let checkedPasswords = 0
  let securityEvents = 0

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, 'recette.invalid')
    const body = await request.json()
    if (url.pathname === '/rest/v1/rpc/begin_password_login') {
      assert.equal(request.headers.get('apikey'), 'service-test')
      return Response.json((attempts.get(body.login_email) ?? 0) >= 5
        ? { retry_after: 900 }
        : { attempt_id: crypto.randomUUID() })
    }
    if (url.pathname === '/rest/v1/rpc/finish_password_login') {
      assert.equal('password' in body, false)
      if (body.login_outcome === 'success') {
        attempts.delete(body.login_email)
        return Response.json(0)
      }
      assert.equal(body.login_outcome, 'invalid')
      const count = (attempts.get(body.login_email) ?? 0) + 1
      attempts.set(body.login_email, count)
      return Response.json(count === 5 ? 900 : 0)
    }
    if (url.pathname === '/rest/v1/security_events') {
      assert.equal(body.event_type, 'login_failed')
      assert.equal('password' in body, false)
      securityEvents += 1
      return new Response(null, { status: 201 })
    }
    assert.equal(url.pathname, '/auth/v1/token')
    assert.equal(url.searchParams.get('grant_type'), 'password')
    assert.equal(request.headers.get('apikey'), 'anon-test')
    checkedPasswords += 1
    if (body.email === 'autre@example.test' && body.password === 'valide-en-recette') {
      return Response.json({
        access_token: 'acces-test', refresh_token: 'refresh-test', token_type: 'bearer', expires_in: 3600,
        user: { id: 'autre-compte', email: body.email, email_confirmed_at: '2026-12-16T00:00:00Z' },
      })
    }
    return Response.json({ code: 'invalid_credentials', message: 'Invalid login credentials' }, {
      status: 400,
      headers: { 'x-supabase-api-version': '2024-01-01' },
    })
  }

  function login(email: string, browser: string, password = 'incorrect-en-recette') {
    return handleRequest(new Request('https://recette.invalid/password-login', {
      method: 'POST',
      headers: { 'User-Agent': browser },
      body: JSON.stringify({ email, password }),
    }))
  }

  try {
    for (const [key, value] of Object.entries(environment)) Deno.env.set(key, value)
    for (let count = 1; count <= 5; count += 1) {
      const response = await login('Equipe@example.test', 'Edge')
      assert.equal(response.status, count === 5 ? 429 : 400)
    }
    const blocked = await login(' EQUIPE@example.test ', 'Chrome', 'valide-en-recette')
    assert.equal(blocked.status, 429)
    assert.equal(blocked.headers.get('Retry-After'), '900')
    assert.equal(blocked.headers.get('Cache-Control'), 'no-store')
    assert.deepEqual(await blocked.json(), { code: 'login_rate_limit', retryAfter: 900 })
    assert.equal(checkedPasswords, 5)
    assert.equal((await login('autre@example.test', 'Chrome')).status, 400)
    assert.equal(checkedPasswords, 6)
    const connected = await login('autre@example.test', 'Chrome', 'valide-en-recette')
    assert.equal(connected.status, 200)
    assert.equal(connected.headers.get('Cache-Control'), 'no-store')
    assert.deepEqual(await connected.json(), { access_token: 'acces-test', refresh_token: 'refresh-test' })
    assert.equal(securityEvents, 6)
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
})
