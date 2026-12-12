import ReminderList from './ReminderList'
import PushSettings from './PushSettings'
import { useReminders } from '../hooks/useReminders'
import { useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Bell,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import HistoryIcon from './HistoryIcon'
import { db } from '../db/db'
import { useSyncStatus } from '../hooks/useSyncStatus'
import {
  canManageUsers,
  canViewActivityLog,
  canViewApprovals,
} from '../lib/permissions'
import { ROLE_BADGE_CLASS, ROLE_LABELS } from '../lib/roles'
import { syncPending } from '../lib/sync'
import { subscribeToToasts } from '../lib/toast'
import type { AppToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

const baseNavigation: {
  to: string
  label: string
  end?: boolean
  icon?: ComponentType<{ className?: string }>
}[] = [
  { to: '/', label: 'Tableau de bord', end: true, icon: LayoutDashboard },
  { to: '/invoices', label: 'Factures', icon: FileText },
  { to: '/reminders', label: 'Rappels', icon: Bell },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/products', label: 'Produits', icon: Package },
  {
    to: '/activity',
    label: "Journal d'activité",
    icon: HistoryIcon,
  },
  {
    to: '/security',
    label: 'Sécurité',
    icon: ShieldCheck,
  },
]

export default function Layout() {
  const signOut = useAuthStore((state) => state.signOut)
  const userProfile = useAuthStore((state) => state.userProfile)
  const drawer = useRef<HTMLDialogElement>(null)
  const { items, markRead } = useReminders()
  const unread = items.filter(r => r.offset <= 2 && !r.read)
  const online = useSyncStatus()
  const location = useLocation()
  const role = userProfile && !userProfile.disabled ? userProfile.role : null

  const navigation = baseNavigation.filter((item) => {
    if (item.to === '/activity' || item.to === '/security') {
      return canViewActivityLog(role)
    }
    return true
  })
  if (canManageUsers(role)) {
    navigation.push({ to: '/users', label: 'Utilisateurs', icon: UserCog })
  }

  const [isSyncing, setIsSyncing] = useState(false)
  const [toast, setToast] = useState<AppToast | null>(null)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  // Le tiroir mobile est mémorisé pour la route où il a été ouvert : un
  // changement de pathname le referme sans setState dans un effet.
  const [openPath, setOpenPath] = useState<string | null>(null)
  const sidebarOpen = openPath === location.pathname

  // Demandes d'approbation en attente (ticket 73.E) : compteur local, mis à
  // jour dès qu'une facture est soumise ou décidée sur cet appareil.
  const approvalsCount = useLiveQuery(
    () =>
      db.invoices
        .where('status')
        .equals('pending_approval')
        .filter((invoice) => !invoice.deletedAt)
        .count(),
    [],
  )

  const pendingCount = useLiveQuery(async () => {
    const [clients, products, invoices, history, reads] = await Promise.all([
      db.clients.where('syncStatus').equals('pending').count(),
      db.products.where('syncStatus').equals('pending').count(),
      db.invoices.where('syncStatus').equals('pending').count(),
      db.invoice_history.where('syncStatus').equals('pending').count(),
      db.reminder_reads.where('userId').equals(userProfile?.id ?? '').filter(r => r.syncStatus === 'pending').count(),
    ])
    return clients + products + invoices + history + reads
  }, [userProfile?.id])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => subscribeToToasts(setToast), [])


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
      <button
        type="button"
        onClick={() => setOpenPath(location.pathname)}
        aria-label="Ouvrir le menu"
        aria-controls="app-sidebar"
        aria-expanded={sidebarOpen}
        className="fixed left-4 top-4 z-30 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-black text-white shadow-lg lg:hidden"
      >
        <Menu aria-hidden="true" className="h-5 w-5" />
      </button>

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Fermer le menu"
          onClick={() => setOpenPath(null)}
          className="fixed inset-0 z-40 cursor-default bg-black/50 lg:hidden"
        />
      )}

      <aside
        id="app-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col overflow-y-auto bg-brand-black text-white transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-6 py-6">
          <span className="font-header text-lg font-bold tracking-wide text-brand-red">
            FACTURA GCFI-TELECOM
          </span>
          <div className="flex items-center gap-1">
            {canViewApprovals(role) && (
              <Link
                to="/approvals"
                onClick={() => setOpenPath(null)}
                aria-label={`Demandes d’approbation, ${approvalsCount ?? 0} en attente`}
                title="Demandes d’approbation"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded text-white/80 hover:bg-white/10 hover:text-white"
              >
                <Bell aria-hidden="true" className="h-5 w-5" />
                {(approvalsCount ?? 0) > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-[1.15rem] rounded-full bg-brand-red px-1 text-center text-[10px] font-bold leading-4 text-white">
                    {(approvalsCount ?? 0) > 9 ? '9+' : approvalsCount}
                  </span>
                )}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setOpenPath(null)}
              aria-label="Fermer le menu"
              className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </div>

        <nav className="flex flex-col gap-1 px-2">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpenPath(null)}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded px-4 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-red text-white'
                    : 'text-white hover:bg-white/10'
                }`
              }
            >
              {item.icon && <item.icon className="h-4 w-4 shrink-0" />}
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-white/10 p-3">
          {userProfile && (
            <div className="mb-3 px-1">
              <p className="truncate text-sm font-medium text-white">
                {userProfile.fullName}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-xs text-white/60">
                  {userProfile.email}
                </p>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${ROLE_BADGE_CLASS[userProfile.role]}`}
                >
                  {ROLE_LABELS[userProfile.role]}
                </span>
                <button aria-label={`Rappels, ${unread.length} non lus`} title="Rappels" onClick={() => drawer.current?.showModal()} className="flex items-center gap-1">
                  <Bell size={18} aria-hidden="true" />{unread.length}
                </button>
              </div>
              {role && <PushSettings key={userProfile.id} userId={userProfile.id} />}
            </div>
          )}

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

          {/* Version déployée : identifie le build servi en production. */}
          <p
            className="mt-3 border-t border-white/10 px-1 pt-3 text-xs text-gray-500"
            title={import.meta.env.VITE_COMMIT_SHA || 'dev'}
          >
            v0.2.0 — {(import.meta.env.VITE_COMMIT_SHA || 'dev').slice(0, 7)}
          </p>
        </div>
      </aside>

      <main className="flex-1 overflow-auto bg-[#FAFAFA] p-4 pt-20 sm:p-6 sm:pt-20 lg:p-8">
        <dialog ref={drawer} aria-label="Rappels non lus" className="fixed inset-y-0 left-auto right-0 m-0 ml-auto h-full max-h-full w-full max-w-md overflow-auto p-5 backdrop:bg-black/40">
          <div className="flex justify-between"><h2 className="text-xl font-bold">Rappels non lus</h2>
            <button title="Fermer" aria-label="Fermer" onClick={() => drawer.current?.close()}><X /></button></div>
          <ReminderList rows={unread} markRead={markRead} close={() => drawer.current?.close()} />
          <Link to="/reminders" className="underline" onClick={() => drawer.current?.close()}>Tous les rappels</Link>
        </dialog>
        <Outlet />
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed right-4 top-4 z-[60] rounded px-4 py-3 text-sm font-semibold text-white shadow-lg ${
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
