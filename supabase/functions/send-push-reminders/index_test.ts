import assert from 'node:assert/strict'
import { createECDH, randomBytes } from 'node:crypto'
import webpush from 'npm:web-push@3.6.7'
import { dispatch } from './dispatch.ts'

Deno.test('J+1 : envoi chiffré, puis confirmation après acceptation du service push', async () => {
  const keys = webpush.generateVAPIDKeys()
  const env = { VAPID_PUBLIC_KEY:keys.publicKey, VAPID_PRIVATE_KEY:keys.privateKey, PUSH_CRON_TOKEN:'test',
    SUPABASE_URL:'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY:'test-key' }
  const saved = Object.keys(env).map(key => [key,Deno.env.get(key)] as const)
  const previous = fetch
  const clientKey = createECDH('prime256v1').generateKeys().toString('base64url')
  const job = { invoice_id:'fixture',subscription_id:'s',due_date:'2026-12-10',offset_days:1,
    endpoint:'https://fcm.googleapis.com/test',keys:{p256dh:clientKey,auth:randomBytes(16).toString('base64url')},
    total:1500,number:'TEST',client:'Client de recette' }
  let claimed = false, accepted = false, confirmed = false
  try {
    for (const [k,v] of Object.entries(env)) Deno.env.set(k,v)
    globalThis.fetch = async (input,init) => {
      const req = new Request(input,init)
      if (req.url.endsWith('/prepare_push_reminders')) return Response.json(null)
      if (req.url.endsWith('/claim_push_reminders')) {
        const rows = claimed ? [] : [job]
        claimed = true
        return Response.json(rows)
      }
      if (req.url === job.endpoint) {
        assert.equal(req.headers.get('content-encoding'),'aes128gcm')
        assert.match(req.headers.get('authorization') ?? '',/^vapid /)
        assert.ok((await req.arrayBuffer()).byteLength > 100)
        accepted = true
        return new Response(null,{status:201})
      }
      if (req.url.endsWith('/finish_push_reminder')) {
        assert.ok(accepted)
        confirmed = true
        return Response.json(null)
      }
      throw Error('Requête inattendue')
    }
    const request = (token:string) => new Request('https://example.invalid/task',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({invoiceId:'fixture'})})
    assert.equal((await dispatch(request('invalide'))).status,403)
    const result = await dispatch(request('test'))
    assert.deepEqual(await result.json(),{accepted:1,failed:0,expired:0})
    assert.ok(confirmed)
  } finally {
    globalThis.fetch = previous
    for (const [k,v] of saved) if (v === undefined) Deno.env.delete(k); else Deno.env.set(k,v)
  }
})
