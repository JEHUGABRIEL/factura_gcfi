import type { SupabaseClient } from '@supabase/supabase-js'

export const permissionMessage = 'Vous pouvez réactiver les notifications dans les paramètres de votre navigateur.'

export function vapidKey(encoded: string) {
  const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  if (bytes.length !== 65 || bytes[0] !== 4) throw new Error('Clé publique de notification invalide.')
  return bytes
}

export async function hasSubscription(client: SupabaseClient, userId: string, sub: PushSubscription) {
  const { data, error } = await client.from('push_subscriptions').select('id')
    .eq('user_id', userId).eq('endpoint', sub.endpoint).maybeSingle()
  if (error) throw new Error('Vérification de l’abonnement impossible. Vérifiez votre connexion.')
  return Boolean(data)
}

async function verifyUser(client: SupabaseClient, userId: string) {
  const { data, error } = await client.auth.getUser()
  if (error || data.user?.id !== userId) throw new Error('Session expirée. Reconnectez-vous.')
}

export async function enablePush(client: SupabaseClient, manager: PushManager, userId: string, key: string) {
  await verifyUser(client, userId)
  const options = {userVisibleOnly: true, applicationServerKey: vapidKey(key)}
  let sub = await manager.getSubscription()
  for (let attempt = 0; attempt < 2; attempt++) {
    sub ??= await manager.subscribe(options)
    const { keys } = sub.toJSON()
    if (!keys?.auth || !keys.p256dh) throw new Error('Le navigateur a fourni un abonnement incomplet.')
    const {error} = await client.from('push_subscriptions').insert({user_id:userId, endpoint:sub.endpoint, keys})
    if (!error) return
    if (error.code !== '23505') throw new Error('Enregistrement impossible. Vérifiez votre connexion puis réessayez.')
    if (await hasSubscription(client, userId, sub)) return
    // Sur un navigateur partagé, créer un nouvel endpoint propre au compte.
    if (attempt === 0 && await sub.unsubscribe()) sub = null
    else break
  }
  throw new Error('Impossible de renouveler l’abonnement sur ce navigateur.')
}

export async function disablePush(client: SupabaseClient, manager: PushManager, userId: string) {
  await verifyUser(client, userId)
  const sub = await manager.getSubscription()
  if (!sub) return
  const {error} = await client.from('push_subscriptions').delete().eq('user_id',userId).eq('endpoint',sub.endpoint)
  if (error) throw new Error('Suppression impossible. Vérifiez votre connexion puis réessayez.')
  if (!(await sub.unsubscribe()) && await manager.getSubscription()) throw new Error('Réessayez pour terminer la désactivation sur ce navigateur.')
}
