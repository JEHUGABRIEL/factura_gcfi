import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

function trustedEndpoint(value: string) {
  const url = new URL(value)
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname)
      || url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com'))
}

type Job = { invoice_id: string; due_date: string; offset_days: number; subscription_id: string;
  endpoint: string; keys: {auth:string; p256dh:string}; number:string; client:string; total:number }

export async function dispatch(req: Request) {
  if (req.method !== 'POST') return new Response(null, {status:405})
  const token = Deno.env.get('PUSH_CRON_TOKEN')
  if (!token || req.headers.get('authorization') !== 'Bearer ' + token) return new Response(null, {status:403})
  const body = await req.text()
  let target: string | null = null
  if (body) {
    try {
      const data = JSON.parse(body)
      if (!data || typeof data !== 'object' || Array.isArray(data) ||
        ('invoiceId' in data && (typeof data.invoiceId !== 'string' || !data.invoiceId))) throw Error()
      target = data.invoiceId ?? null
    } catch { return new Response(null, {status:400}) }
  }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  webpush.setVapidDetails('https://factura-rca.vercel.app', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)
  const args = { target_invoice: target }
  await db.rpc('prepare_push_reminders', args).throwOnError()
  let accepted = 0, failed = 0, expired = 0
  const retry: Job[] = []
  for (;;) {
    const {data} = await db.rpc('claim_push_reminders', args).throwOnError()
    if (!data?.length) break
    await Promise.all((data as Job[]).map(async job => {
      try {
        if (!trustedEndpoint(job.endpoint)) throw Error('Service push non reconnu')
        const offset = job.offset_days
        const days = Math.abs(offset) + (Math.abs(offset) === 1 ? ' jour' : ' jours')
        const payload = {
          title: 'Rappel facture ' + job.number,
          body: job.client + ', ' + Number(job.total).toLocaleString('fr-FR') + ' FCFA, ' +
            (offset < 0 ? 'échéance dans ' : 'en retard de ') + days,
          icon: '/pwa-192.png', url: '/invoices/' + encodeURIComponent(job.invoice_id),
          tag: JSON.stringify([job.invoice_id, job.due_date, offset]),
        }
        const request = webpush.generateRequestDetails({endpoint:job.endpoint, keys:job.keys}, JSON.stringify(payload), {TTL: 3600})
        const res = await fetch(job.endpoint, {method:'POST', headers:request.headers, body:new Uint8Array(request.body),
          redirect:'error', signal:AbortSignal.timeout(10000)})
        await res.body?.cancel()
        if (res.status === 404 || res.status === 410) {
          await db.from('push_subscriptions').delete().eq('id',job.subscription_id).throwOnError()
          expired++
        } else if (res.ok) {
          await db.rpc('finish_push_reminder', {inv:job.invoice_id,due:job.due_date,off_days:offset,sub:job.subscription_id}).throwOnError()
          accepted++
        } else {
          retry.push(job)
          failed++
        }
      } catch {
        // Si la réponse a été perdue après envoi, conserver la réservation pour éviter un doublon.
        failed++
      }
    }))
  }
  for (const job of retry) {
    await db.from('push_deliveries').update({state:'pending'}).eq('invoice_id', job.invoice_id)
      .eq('due_date',job.due_date).eq('offset_days',job.offset_days).eq('subscription_id',job.subscription_id)
      .eq('state','claimed').throwOnError()
  }
  return Response.json({accepted,expired,failed}, {status:failed ? 502 : 200})
}
