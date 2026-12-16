import assert from 'node:assert/strict'
import { handleRequest } from './handler.ts'

type Row = Record<string, unknown>

const month = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Bangui',
  year: 'numeric',
  month: '2-digit',
}).format(new Date())

const invoices: Row[] = [
  {
    number: 'N°12/1512/26-GCFI',
    reference: 'N°12/D-GCFI/26',
    document_type: 'invoice',
    status: 'sent',
    total: 85000,
    date: '2026-12-10',
    due_date: '2026-12-20',
    approved_at: '2026-12-10T09:00:00Z',
    sent_at: '2026-12-11T09:00:00Z',
    rejection_reason: null,
    deleted_at: null,
  },
  {
    number: 'N°13/1512/26-GCFI',
    reference: 'N°13/D-GCFI/26',
    document_type: 'invoice',
    status: 'paid',
    total: 120000,
    date: `${month}-12`,
    due_date: null,
    approved_at: '2026-12-12T09:00:00Z',
    sent_at: '2026-12-12T10:00:00Z',
    rejection_reason: null,
    deleted_at: null,
  },
  {
    number: 'N°14/1512/26-GCFI',
    reference: 'N°14/D-GCFI/26',
    document_type: 'proforma',
    status: 'draft',
    total: 50000,
    date: '2026-12-12',
    due_date: null,
    approved_at: null,
    sent_at: null,
    rejection_reason: null,
    deleted_at: null,
  },
  {
    number: 'N°15/1512/26-GCFI',
    reference: 'N°15/D-GCFI/26',
    document_type: 'invoice',
    status: 'pending_approval',
    total: 40000,
    date: '2026-12-13',
    due_date: null,
    approved_at: null,
    sent_at: null,
    rejection_reason: null,
    deleted_at: null,
  },
]

function likeToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .split('%')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${escaped}$`)
}

function matchesFilter(condition: string, actual: unknown): boolean {
  if (condition.startsWith('eq.')) return String(actual ?? '') === condition.slice(3)
  if (condition.startsWith('like.')) return likeToRegExp(condition.slice(5)).test(String(actual ?? ''))
  if (condition.startsWith('ilike.')) return likeToRegExp(condition.slice(6)).test(String(actual ?? '').toLowerCase())
  if (condition.startsWith('in.(') && condition.endsWith(')')) {
    return condition.slice(4, -1).split(',').includes(String(actual ?? ''))
  }
  if (condition === 'is.null') return actual === null || actual === undefined
  return true
}

function filterRows(rows: Row[], url: URL): Row[] {
  let filtered = rows
  for (const [key, value] of url.searchParams) {
    if (['select', 'order', 'limit'].includes(key)) continue
    if (key === 'deleted_at') {
      filtered = filtered.filter((row) => matchesFilter(value, row.deleted_at))
      continue
    }
    filtered = filtered.filter((row) => matchesFilter(value, row[key]))
  }
  const limit = Number(url.searchParams.get('limit') ?? '0')
  if (Number.isFinite(limit) && limit > 0) filtered = filtered.slice(0, limit)
  return filtered
}

Deno.test('aide : authentification, validation, Gemini nettoyé et journalisation', async () => {
  const environment = {
    SUPABASE_URL: 'https://recette.invalid',
    SUPABASE_ANON_KEY: 'anon-test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-test',
    GEMINI_API_KEY: 'gemini-test',
  }
  const previous = new Map(Object.keys(environment).map(key => [key, Deno.env.get(key)]))
  const originalFetch = globalThis.fetch
  const prompts: string[] = []
  const securityEvents: Row[] = []
  const dataQueries: { path: string; authorization: string | null; apikey: string | null }[] = []
  let pending = false
  let unavailable = false
  let role: 'secretary' | 'admin' | 'superadmin' = 'secretary'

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
    if (url.pathname === '/rest/v1/profiles') {
      const profile = {
        role,
        disabled: false,
        full_name: 'Agent Test',
        email: 'agent@example.test',
        must_change_password: pending,
        password_was_reset: false,
      }
      return Response.json(req.headers.get('accept')?.includes('object') ? profile : [profile])
    }
    if (url.pathname === '/rest/v1/security_events') {
      const body = await req.clone().json().catch(() => null)
      if (req.method === 'POST' && body) securityEvents.push(body as Row)
      return new Response(null, { status: 201 })
    }
    if (url.pathname === '/rest/v1/invoices') {
      dataQueries.push({
        path: url.pathname,
        authorization: req.headers.get('authorization'),
        apikey: req.headers.get('apikey'),
      })
      return Response.json(filterRows(invoices, url))
    }
    if (url.pathname === '/rest/v1/clients') {
      dataQueries.push({
        path: url.pathname,
        authorization: req.headers.get('authorization'),
        apikey: req.headers.get('apikey'),
      })
      return Response.json([{ id: 'c1' }, { id: 'c2' }])
    }
    if (url.pathname === '/rest/v1/products') {
      dataQueries.push({
        path: url.pathname,
        authorization: req.headers.get('authorization'),
        apikey: req.headers.get('apikey'),
      })
      return Response.json([{ id: 'p1' }])
    }
    throw new Error(`URL inattendue : ${url.pathname}`)
  }

  const adminToken = `e30.${btoa(JSON.stringify({ aal: 'aal2' })).replace(/=+$/, '')}.sig`

  function request(body: unknown, authenticated = true, token = 'session-test') {
    return handleRequest(new Request('https://recette.invalid/factura-help', {
      method: 'POST',
      headers: authenticated ? { Authorization: `Bearer ${token}` } : {},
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
      null,
      {},
      { topic: 'constructor' },
      { topic: 'texte confidentiel' },
      { topic, invoiceId: 'id-prive' },
      { topic, data: { kind: 'summary' } },
      { data: { kind: 'summary' }, question: 'test' },
      { data: { kind: 'delete' } },
      { data: { kind: 'invoice', query: "N°12' OR 1=1" } },
      { data: { kind: 'summary' }, extra: true },
      { question: 42 },
      { question: '   ' },
    ]) {
      assert.equal((await request(invalid)).status, 400, JSON.stringify(invalid))
    }
    assert.equal(prompts.length, 0)
    assert.equal(securityEvents.length, 0)
    assert.equal(dataQueries.length, 0)

    // Sujet seul (comportement existant conservé).
    const response = await request({ topic })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { answer: 'Ouvrez le brouillon.' })
    assert.equal(prompts.length, 1)
    assert.match(prompts[0], /Guide :/)
    assert.match(prompts[0], /Soumettre un document pour envoi/)
    assert.match(prompts[0], /Supprimer une facture/)
    assert.doesNotMatch(prompts[0], /agent@example|id-prive|session-test|gemini-test|service-test/)

    const event = securityEvents.at(-1)
    assert.equal(event?.event_type, 'help_requested')
    assert.equal(event?.subject, topic)
    assert.deepEqual(event?.details, {
      mode: 'guide',
      topic,
      question_transmise: false,
      provider: 'gemini',
    })

    // Sujet + question : la question est nettoyée avant Gemini.
    const question = 'Comment soumettre la facture pour Alice, 72 00 00 00, alice@example.test, 85 000 FCFA ?'
    const withQuestion = await request({ topic, question })
    assert.equal(withQuestion.status, 200)
    assert.equal(prompts.length, 2)
    assert.match(prompts[1], /\[nom\]/)
    assert.match(prompts[1], /\[email\]/)
    assert.doesNotMatch(prompts[1], /Alice|72|alice@|85 000|agent@example|id-prive|session-test|gemini-test|service-test/)
    assert.doesNotMatch(JSON.stringify(securityEvents.at(-1)), /Alice|alice@|72 00|85 000/)
    assert.equal((securityEvents.at(-1)?.details as Row).question_transmise, true)

    // Question libre : Gemini reçoit le guide complet et choisit la procédure.
    const freeQuestion = await request({ question: 'Comment récupérer une facture supprimée ?' })
    assert.equal(freeQuestion.status, 200)
    assert.deepEqual(await freeQuestion.json(), { answer: 'Ouvrez le brouillon.' })
    assert.equal(prompts.length, 3)
    assert.match(prompts[2], /Récupérer une facture supprimée/)
    assert.match(prompts[2], /Comment récupérer une facture supprimée/)
    assert.equal(securityEvents.at(-1)?.subject, 'question-libre')

    // Outils de données : lecture avec la session de l'utilisateur, jamais service_role.
    const summary = await request({ data: { kind: 'summary' } })
    assert.equal(summary.status, 200)
    const summaryText = (await summary.json()).answer as string
    assert.match(summaryText, /Factures actives : 3/)
    assert.match(summaryText, /Impayés \(envoyées ou partielles\) : 1 facture, 85 000 FCFA/)
    assert.match(summaryText, /Chiffre d’affaires payé ce mois : 120 000 FCFA/)
    assert.match(summaryText, /Proformas ouvertes : 1\. Clients actifs : 2\. Produits actifs : 1\./)
    assert.ok(dataQueries.every((query) => query.authorization === 'Bearer session-test'))
    assert.ok(dataQueries.every((query) => query.apikey === 'anon-test'))
    assert.equal(prompts.length, 3)
    assert.equal(securityEvents.at(-1)?.subject, 'summary')
    assert.equal((securityEvents.at(-1)?.details as Row).provider, 'factura')

    const unpaid = await request({ data: { kind: 'unpaid' } })
    assert.equal(unpaid.status, 200)
    const unpaidText = (await unpaid.json()).answer as string
    assert.match(unpaidText, /Factures impayées : 1 facture pour un total de 85 000 FCFA/)
    assert.match(unpaidText, /N°12\/1512\/26-GCFI : Envoyée, 85 000 FCFA — échéance 20\/12\/2026/)
    assert.doesNotMatch(unpaidText, /N°13|N°14|N°15/)

    const lookup = await request({ data: { kind: 'invoice', query: 'N°12' } })
    assert.equal(lookup.status, 200)
    const lookupText = (await lookup.json()).answer as string
    assert.match(lookupText, /Facture N°12\/1512\/26-GCFI/)
    assert.match(lookupText, /statut « Envoyée »/)
    assert.match(lookupText, /total 85 000 FCFA/)
    assert.doesNotMatch(lookupText, /Alice|alice@|agent@example/)

    const missing = await request({ data: { kind: 'invoice', query: 'N°999' } })
    assert.equal(missing.status, 200)
    assert.match((await missing.json()).answer, /Aucune facture active ne correspond/)

    // Approbations en attente : secrétaire refusée, admin sans AAL2 refusé, admin AAL2 accepté.
    assert.equal((await request({ data: { kind: 'pending-approvals' } })).status, 403)
    role = 'admin'
    assert.equal((await request({ data: { kind: 'pending-approvals' } })).status, 403)
    const approvals = await request({ data: { kind: 'pending-approvals' } }, true, adminToken)
    assert.equal(approvals.status, 200)
    const approvalsText = (await approvals.json()).answer as string
    assert.match(approvalsText, /Factures en attente d’approbation : 1 facture/)
    assert.match(approvalsText, /N°15\/1512\/26-GCFI : 40 000 FCFA/)
    assert.equal(securityEvents.filter((entry) => entry.event_type === 'help_requested').length, 8)
    assert.ok(securityEvents.some((entry) => entry.event_type === 'forbidden_admin_function'))

    unavailable = true
    assert.equal((await request({ topic })).status, 503)
    Deno.env.delete('GEMINI_API_KEY')
    assert.equal((await request({ topic })).status, 503)
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of previous) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
})
