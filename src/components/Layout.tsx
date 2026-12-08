import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useSyncStatus } from '../hooks/useSyncStatus'
import { syncPending } from '../lib/sync'
import { useAuthStore } from '../store/auth'

const navigation: { to: string; label: string; end?: boolean }[] = [
  { to: '/', label: 'Tableau de bord', end: true },
  { to: '/invoices', label: 'Factures' },
  { to: '/clients', label: 'Clients' },
  { to: '/products', label: 'Produits' },
]

type Toast = {
  type: 'success' | 'error'
  message: string
}

export default function Layout() {
  const signOut = useAuthStore((state) => state.signOut)
  const online = useSyncStatus()

  const [isSyncing, setIsSyncing] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)

  const pendingCount = useLiveQuery(async () => {
    const [clients, products, invoices] = await Promise.all([
      db.clients.where('syncStatus').equals('pending').count(),
      db.products.where('syncStatus').equals('pending').count(),
      db.invoices.where('syncStatus').equals('pending').count(),
    ])
    return clients + products + invoices
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  async function handleSync() {
    setIsSyncing(true)
    try {
      const outcome = await syncPending()

      if (!outcome.ok) {
        setToast({
          type: 'error',
          message: outcome.message ?? 'Synchronisation impossible.',
        })
        return
      }

      const details: string[] = []
      if (outcome.synced > 0) {
        details.push(`${outcome.synced} envoyé(s)`)
      }
      if (outcome.pulled > 0) {
        details.push(`${outcome.pulled} récupéré(s)`)
      }

      setToast({
        type: 'success',
        message:
          details.length === 0
            ? 'Rien à synchroniser.'
            : `${details.join(', ')}.`,
      })
    } catch (err) {
      setToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Synchronisation impossible.',
      })
    } finally {
      setIsSyncing(false)
    }
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col bg-brand-black text-white">
        <div className="px-6 py-6">
          <span className="text-lg font-bold tracking-wide text-brand-red">
            FACTURA RCA
          </span>
        </div>

        <nav className="flex flex-col gap-1 px-2">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `rounded px-4 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-red text-white'
                    : 'text-white hover:bg-white/10'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-white/10 p-3">
          <div className="mb-3 flex items-center gap-2 px-1 text-xs font-medium">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${
                online ? 'bg-green-500' : 'bg-amber-500'
              }`}
            />
            <span className="text-white">
              {online ? 'En ligne' : 'Hors ligne'}
            </span>
          </div>

          {(pendingCount ?? 0) > 0 && (
            <p className="mb-3 px-1 text-xs text-amber-300">
              {pendingCount} en attente de synchronisation
            </p>
          )}

          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={!online || isSyncing}
            className="mb-2 w-full rounded border border-white/20 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSyncing ? 'Synchronisation…' : 'Synchroniser maintenant'}
          </button>

          <button
            type="button"
            onClick={() => setShowLogoutConfirm(true)}
            className="w-full rounded px-3 py-2 text-left text-sm font-medium text-white hover:bg-brand-red"
          >
            Déconnexion
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-auto p-6">
        <Outlet />
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed right-4 top-4 z-50 rounded px-4 py-3 text-sm font-semibold text-white shadow-lg ${
            toast.type === 'success' ? 'bg-green-600' : 'bg-brand-red'
          }`}
        >
          {toast.message}
        </div>
      )}

      {showLogoutConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-title"
        >
          <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow-xl">
            <h2 id="logout-title" className="text-lg font-bold text-brand-black">
              Déconnexion
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Voulez-vous vraiment vous déconnecter ?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false)
                  void signOut()
                }}
                className="rounded bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Déconnecter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
