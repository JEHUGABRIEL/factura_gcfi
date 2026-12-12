import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { disablePush, enablePush, hasSubscription } from './browserPush.ts'

test('abonnement, réactivation et désabonnement du navigateur secrétaire', async () => {
  const endpoint = 'https://push.example.test/fixture'
  let stored: Record<string, unknown> | null = null
  let local: PushSubscription | null = null
  const sub: PushSubscription = { endpoint, expirationTime:null, getKey:() => null,
    options:{applicationServerKey:null,userVisibleOnly:true},
    toJSON: () => ({keys:{auth:'secret-test',p256dh:'key-test'}}),
    unsubscribe: async () => { local = null; return true } }
  const manager = { getSubscription: async () => local, subscribe: async (options: PushSubscriptionOptionsInit) => {
    assert.equal(options.userVisibleOnly,true)
    assert.equal((options.applicationServerKey as Uint8Array).length,65)
    local = sub
    return sub
  }} as PushManager
  const client = createClient('https://example.test','anon',{
    global:{headers:{Authorization:'Bearer test'},fetch:async(input,init) => {
      const req = new Request(input,init)
      if (req.url.endsWith('/auth/v1/user')) return Response.json({id:'secretaire',aud:'authenticated'})
      assert.equal(new URL(req.url).pathname,'/rest/v1/push_subscriptions')
      if (req.method === 'POST') {
        if (stored) return Response.json({code:'23505',message:'doublon'},{status:409})
        stored = await req.json()
        return new Response(null,{status:201})
      }
      assert.equal(new URL(req.url).searchParams.get('user_id'),'eq.secretaire')
      assert.equal(new URL(req.url).searchParams.get('endpoint'),'eq.'+endpoint)
      if (req.method === 'DELETE') { stored = null; return new Response(null,{status:204}) }
      return Response.json(stored ? [{id:'test'}] : [])
    }},
    auth:{persistSession:false,autoRefreshToken:false},
  })
  const key = Buffer.from([4,...new Array(64).fill(0)]).toString('base64url')
  await enablePush(client,manager,'secretaire',key)
  assert.deepEqual(stored,{user_id:'secretaire',endpoint,keys:sub.toJSON().keys})
  await enablePush(client,manager,'secretaire',key)
  assert.equal(await hasSubscription(client,'secretaire',sub),true)
  await disablePush(client,manager,'secretaire')
  assert.equal(stored,null)
  assert.equal(await manager.getSubscription(),null)
})

test('le service worker affiche le rappel et ouvre la facture au clic', async () => {
  const origin = 'https://factura.example.test'
  const path = '/invoices/fixture'
  let notification: NotificationOptions | undefined
  let opened = ''
  const handlers = new Map<string,(event: object) => void>()
  const worker = {
    location:{origin}, addEventListener:handlers.set.bind(handlers),
    registration:{showNotification:async(title:string,options:NotificationOptions) => {
      assert.equal(title,'Rappel facture TEST')
      notification = options
    }},
    clients:{matchAll:async() => [],openWindow:async(url:string) => { opened = url }},
  }
  vm.runInNewContext(readFileSync(new URL('../../public/push-events.js',import.meta.url),'utf8'),{self:worker,URL})
  let pending: Promise<unknown> | undefined
  const waitUntil = (p:Promise<unknown>) => { pending = p }
  handlers.get('push')!({data:{json:() => ({title:'Rappel facture TEST',url:path,body:'Échéance demain'})},waitUntil})
  await pending
  assert.equal(notification?.icon,'/pwa-192.png')
  handlers.get('notificationclick')!({notification:{data:notification?.data,close() {}},waitUntil})
  await pending
  assert.equal(opened,origin+path)
})
