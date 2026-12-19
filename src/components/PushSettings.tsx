import { useEffect, useState } from 'react'
import { disablePush, enablePush, hasSubscription, permissionMessage } from '../lib/browserPush'
import { supabase } from '../lib/supabase'
import { showToast } from '../lib/toast'

async function pushManager() {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    // Le plugin PWA enregistre le worker au chargement, y compris en développement.
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Service de notifications indisponible. Rechargez la page.')), 12000)
      }),
    ])
    return registration.pushManager
  } finally { clearTimeout(timeout) }
}

export default function PushSettings({ userId }: { userId: string }) {
  const supported = window.isSecureContext && 'Notification' in window &&
    'serviceWorker' in navigator && 'PushManager' in window
  const key = import.meta.env.VITE_VAPID_PUBLIC_KEY
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    async function check() {
      if (!supported) return
      try {
        const sub = await (await pushManager()).getSubscription()
        const exists = sub ? await hasSubscription(supabase, userId, sub) : false
        if (active) setEnabled(exists)
      } catch (err) {
        if (active) setMessage(err instanceof Error ? err.message : 'Vérification impossible.')
      } finally { if (active) setChecking(false) }
    }
    void check()
    return () => { active = false }
  }, [supported, userId])

  async function toggle() {
    setBusy(true)
    setMessage('')
    try {
      if (enabled) {
        await disablePush(supabase, await pushManager(), userId)
        setEnabled(false)
        showToast({ type: 'success', message: 'Notifications désactivées sur ce navigateur.' })
      } else {
        if (!key) throw new Error('La clé publique des notifications est absente de cette configuration.')
        const permission = await Notification.requestPermission()
        if (permission !== 'granted') throw new Error(permissionMessage)
        await enablePush(supabase, await pushManager(), userId, key)
        setEnabled(true)
        showToast({ type: 'success', message: 'Notifications activées. Vous recevrez un rappel à 9h00 et 18h00 les jours de rappel.' })
      }
    } catch (err) {
      showToast({ type: 'error', message: err instanceof Error ? err.message : 'Modification des notifications impossible.' })
    } finally { setBusy(false) }
  }

  if (!supported) return <p className="mt-2 text-xs">Ce navigateur ne prend pas en charge les notifications Web Push.</p>
  return <div className="mt-1 text-xs">
    <button type="button" disabled={checking || busy} onClick={() => void toggle()} title={message || undefined}
      className="rounded py-0.5 text-left font-medium text-stone-600 underline-offset-2 hover:text-brand-red hover:underline disabled:opacity-50">
      {enabled ? 'Désactiver les notifications' : 'Activer les notifications'}
    </button>
  </div>
}
