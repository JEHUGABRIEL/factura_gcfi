import assert from 'node:assert/strict'
import { handleRequest } from './handler.ts'

Deno.test('aide : authentification, sujet fermé et contenu transmis à Gemini', async () => {
  const environment = {
    SUPABASE_URL: 'https://recette.invalid',
    SUPABASE_ANON_KEY: 'anon-test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test',
    GEMINI_API_KEY: 'gemini-test',
  }
  const previous = new Map(Object.keys(environment).map(key => [key, Deno.env.get(key)]))
  const originalFetch = globalThis.fetch
  const prompts: string[] = []
  let pending = false
  let unavailable = false
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init)
    const url = new URL(req.url)
    if (url.hostname === 'generativelanguage.googleapis.com') {
      assert.equal(req.headers.get('x-goog-api-key'), 'gemini-test')
      assert.equal(req.headers.get('authorization'), null)
      const payload = await req.json()
      assert.deepEqual(payload.generationConfig, {
        maxOutputTokens: 512,
        responseMimeType: 'text/plain',
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
      })
      prompts.push(JSON.stringify(payload.contents))
      if (unavailable) return new Response(null, { status: 429 })
      return Response.json({
        candidates: [{
          finishReason: 'STOP',
          content: {
            parts: [{ text: 'Réflexion interne', thought: true }, { text: 'Ouvrez ' }, { text: 'le brouillon.' }],
          },
        }],
      })
    }
    assert.equal(url.hostname, 'recette.invalid')
    if (url.pathname === '/auth/v1/user') {
      return Response.json({ id: 'id-prive', email: 'agent@example.test', aud: 'authenticated' })
    }
    assert.equal(url.pathname, '/rest/v1/profiles')
    const profile = { role: 'secretary', email: 'agent@example.test', must_change_password: pending }
    return Response.json(req.headers.get('accept')?.includes('object') ? profile : [profile])
  }

  function request(body: unknown, authenticated = true) {
    return handleRequest(new Request('https://recette.invalid/factura-help', {
      method: 'POST',
      headers: authenticated ? { Authorization: 'Bearer session-test' } : {},
      body: JSON.stringify(body),
    }))
  }

  try {
    for (const [key, value] of Object.entries(environment)) Deno.env.set(key, value)
    const topic = 'submit-invoice'
    assert.equal((await request({ topic }, false)).status, 401)
    pending = true
    assert.equal((await request({ topic })).status, 403)
    pending = false
    for (const invalid of [
      null, { topic: 'constructor' }, { topic: 'texte confidentiel' },
      { topic, question: 'Alice 72 00 00 00' }, { topic, invoiceId: 'id-prive' },
    ]) {
      assert.equal((await request(invalid)).status, 400)
    }
    assert.equal(prompts.length, 0)
    const response = await request({ topic })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { answer: 'Ouvrez le brouillon.' })
    assert.equal(prompts.length, 1)
    assert.match(prompts[0], /Soumettre une facture pour envoi/)
    assert.doesNotMatch(prompts[0], /agent@example|id-prive|session-test|gemini-test|service-test|Alice/)
    unavailable = true
    assert.equal((await request({ topic })).status, 503)
    Deno.env.delete('GEMINI_API_KEY')
    assert.equal((await request({ topic })).status, 503)
    assert.equal(prompts.length, 2)
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
})
