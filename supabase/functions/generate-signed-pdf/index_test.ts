import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { handleRequest } from './handler.ts'
import { handleRequest as markSent } from '../mark-invoice-sent/handler.ts'
import { handleRequest as sendEmail } from '../send-invoice-email/handler.ts'

// PNG de contrôle, aucune image de l'entreprise dans les fixtures.
const signature = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWP4z8Dwn4EBAAj+Af/KOtJRAAAAAElFTkSuQmCC', 'base64')
const stamp = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAABCAIAAACUgoPjAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYPgPQQAL/gL+s5qSagAAAABJRU5ErkJggg==', 'base64')

Deno.test('contrôle du profil et du statut avant la lecture des deux PNG', async () => {
  const env = { SUPABASE_URL: 'https://example.invalid', SUPABASE_ANON_KEY: 'anon-test', SUPABASE_SERVICE_ROLE_KEY: 'service-test' }
  const previous = new Map(Object.keys(env).map(k => [k, Deno.env.get(k)]))
  for (const [k, v] of Object.entries(env)) Deno.env.set(k, v)
  const originalFetch = globalThis.fetch
  const tokenFor = (aal: string) => 'header.' + btoa(JSON.stringify({ aal })).replace(/=+$/, '') + '.signature'
  const mfaToken = tokenFor('aal2')
  let role = 'guest'
  let status = 'approved'
  let missingStamp = false
  let disabled = false
  const reads: string[] = []
  // Ticket 81 : les PNG ne sont lisibles qu'avec la clé service_role.
  const storageAuth: (string | null)[] = []
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init)
    const path = new URL(req.url).pathname
    reads.push(path)
    if (path.includes('/storage/')) {
      storageAuth.push(req.headers.get('authorization'))
      if (req.headers.get('authorization') !== 'Bearer service-test') {
        return Response.json({ message: 'forbidden' }, {status: 403})
      }
    }
    if (path === '/auth/v1/user') {
      if (![mfaToken, tokenFor('aal1')].some(token => req.headers.get('authorization') === 'Bearer ' + token)) return Response.json({ message: 'invalid' }, {status: 401})
      return Response.json({ id: 'user-test', aud: 'authenticated' })
    }
    if (path.startsWith('/rest/v1/')) {
      const row = path.endsWith('/profiles') ? { role, disabled } : {
        status, date: '2026-08-18', number: 'T73', client_snapshot: {name: 'Client'},
        lines: [{ description: 'Service', quantity: 1, unitPrice: 10, total: 10 }],
        subtotal: 10, total: 10, discount: 0, vat_amount: 0, vat_rate: 0,
      }
      return Response.json(req.headers.get('accept')?.includes('object') ? row : [row])
    }
    if (path.endsWith('/signature.png')) return new Response(new Uint8Array(signature))
    if (decodeURIComponent(path).endsWith('/cachet(1).png') && !missingStamp) return new Response(new Uint8Array(stamp))
    return Response.json({ message: 'missing' }, {status: 404})
  }
  function request(token = mfaToken) {
    return handleRequest(new Request('https://example.invalid/generate-signed-pdf', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token },
      body: JSON.stringify({ invoiceId: 'test', role: 'admin', status: 'approved' }),
    }))
  }
  try {
    assert.equal((await request('invalid')).status, 401)
    assert.equal((await request()).status, 403)
    role = 'secretary'
    assert.equal((await request()).status, 200)
    for (const endpoint of [markSent, sendEmail]) {
      const response = await endpoint(new Request('https://example.invalid', {
        method: 'POST', headers: {Authorization: 'Bearer ' + mfaToken},
        body: JSON.stringify({invoiceId: 'test', channel: 'download', to: 'test@example.invalid'}),
      }))
      assert.equal(response.status, 403)
    }
    assert.ok(!reads.some(p => p.endsWith('invoices') || p.includes('/storage/')))
    role = 'admin'
    assert.equal((await request(tokenFor('aal1'))).status, 403)
    reads.length = 0
    disabled = true
    assert.equal((await request()).status, 403)
    assert.ok(!reads.some(p => p.endsWith('invoices')))
    disabled = false
    // Les accès au bucket du téléchargement secrétaire ne comptent pas dans
    // la vérification « statut contrôlé avant lecture des PNG ».
    reads.length = 0
    for (status of ['draft', 'ready', 'rejected', 'pending_approval', 'cancelled']) {
      assert.equal((await request()).status, 409)
    }
    assert.ok(!reads.some(p => p.includes('/storage/')))
    // Une secrétaire ne peut pas signer un brouillon, aucun accès au bucket.
    role = 'secretary'
    status = 'draft'
    assert.equal((await request()).status, 409)
    assert.ok(!reads.some(p => p.includes('/storage/')))
    role = 'admin'
    assert.equal((await request(tokenFor('aal1'))).status, 403)
    for (status of ['approved', 'sent', 'paid']) {
      const response = await request()
      assert.equal(response.status, 200)
      const result = await response.json()
      assert.deepEqual(Object.keys(result), ['pdfBase64'])
      const pdf = Buffer.from(result.pdfBase64, 'base64').toString('latin1')
      assert.ok(pdf.startsWith('%PDF-'))
      const imageObjects = pdf.split('endobj').filter(obj => obj.includes('/Subtype /Image'))
      assert.ok(imageObjects.some(obj => obj.includes('/Width 2\n')))
      assert.ok(imageObjects.some(obj => obj.includes('/Width 3\n')))
    }
    assert.ok(reads.some(p => p.endsWith('/signature.png')))
    assert.ok(reads.some(p => decodeURIComponent(p).endsWith('/cachet(1).png')))
    assert.ok(storageAuth.length > 0)
    assert.ok(
      storageAuth.every(header => header === 'Bearer service-test'),
      'lecture du bucket avec service_role, jamais le JWT utilisateur',
    )
    missingStamp = true
    assert.equal((await request()).status, 503)
  } finally {
    globalThis.fetch = originalFetch
    for (const [k, v] of previous) {
      if (v === undefined) Deno.env.delete(k)
      else Deno.env.set(k, v)
    }
  }
})
