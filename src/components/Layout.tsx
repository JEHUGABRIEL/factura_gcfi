import AppBrand from './AppBrand'
import ReminderList from './ReminderList'
import FacturaHelp from './FacturaHelp'
import PushSettings from './PushSettings'
import { useReminders } from '../hooks/useReminders'
import { useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  Bell,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import HistoryIcon from './HistoryIcon'
import { db } from '../db/db'
import { useSyncStatus } from '../hooks/useSyncStatus'
import {
  canAccessUsers,
  canViewActivityLog,
  canViewApprovals,
} from '../lib/permissions'
import { ROLE_LABELS } from '../lib/roles'
import { syncPending } from '../lib/sync'
import { isProductionSupabaseUrl } from '../lib/supabaseEnvironment'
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

type Panel = 'help' | 'reminders'
const helpAvailable = import.meta.env.PROD || !isProductionSupabaseUrl(import.meta.env.VITE_SUPABASE_URL)

export default function Layout({ userId }: { userId: string }) {
  const signOut = useAuthStore((state) => state.signOut)
  const userProfile = useAuthStore((state) => state.userProfile)
  const reminderDialog = useRef<HTMLDialogElement>(null)
  const helpDialog = useRef<HTMLDialogElement>(null)
  const panelStorageKey = `factura:open-panel:${userId}`
  const [openPanel, setOpenPanel] = useState<Panel | null>(() => {
    try {
      const saved = sessionStorage.getItem(panelStorageKey)
      if (saved === 'reminders' || (saved === 'help' && helpAvailable)) return saved
    } catch {
      // Le panneau reste utilisable lorsque le navigateur bloque le stockage.
    }
    return null
  })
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
  if (canViewApprovals(role)) {
    navigation.splice(2, 0, { to: '/approvals', label: 'Approbations', icon: ClipboardCheck })
  }
  if (canAccessUsers(role)) {
    navigation.push({ to: '/users', label: 'Utilisateurs', icon: UserCog })
  }

  const [isSyncing, setIsSyncing] = useState(false)
  const [toast, setToast] = useState<AppToast | null>(null)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  // Le tiroir mobile est mémorisé pour la route où il a été ouvert : un
  // changement de pathname le referme sans setState dans un effet.
  const [openPath, setOpenPath] = useState<string | null>(null)
  const sidebarOpen = openPath === location.pathname
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeMenuButton = useRef<HTMLButtonElement>(null)
  const previousPath = useRef(location.pathname)

  useEffect(() => {
    if (previousPath.current === location.pathname) return
    previousPath.current = location.pathname
    window.scrollTo(0, 0)
  }, [location.pathname])

  useEffect(() => {
    if (sidebarOpen) closeMenuButton.current?.focus({ preventScroll: true })
  }, [sidebarOpen])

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

  useEffect(() => {
    const active = openPanel === 'help' ? helpDialog.current
      : openPanel === 'reminders' ? reminderDialog.current : null
    for (const dialog of [helpDialog.current, reminderDialog.current]) {
      if (dialog && dialog !== active && dialog.open) dialog.close()
    }
    if (active && !active.open) active.showModal()
  }, [openPanel])

  function selectPanel(panel: Panel | null) {
    setOpenPanel(panel)
    try {
      if (panel) sessionStorage.setItem(panelStorageKey, panel)
      else sessionStorage.removeItem(panelStorageKey)
    } catch {
      // L’état courant est déjà conservé en mémoire.
    }
  }

  function closePanel() {
    selectPanel(null)
  }

  function closeMenu() {
    setOpenPath(null)
    menuButton.current?.focus({ preventScroll: true })
  }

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

  const reminderButton = (
    <button
      type="button"
      aria-label={`Rappels, ${unread.length} non lus`}
      aria-haspopup="dialog"
      title="Rappels"
      onClick={() => selectPanel('reminders')}
      className="relative grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-700 hover:bg-stone-200 lg:h-8 lg:w-8"
    >
      <Bell size={19} aria-hidden="true" />
      {unread.length > 0 && <span className="absolute right-0 top-0 rounded-full bg-brand-red px-1 text-[10px] font-bold leading-4 text-white lg:-right-1 lg:-top-1">{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
  )

  return (
    <div data-mobile-menu={sidebarOpen ? 'open' : undefined} className="flex min-h-dvh min-w-0 flex-col lg:flex-row">
      <header className="sticky top-0 z-30 flex shrink-0 items-center gap-2.5 border-b border-stone-200 bg-[#fffefc] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-6 lg:hidden">
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpenPath(location.pathname)}
          aria-label="Ouvrir le menu"
          aria-controls="app-sidebar"
          aria-expanded={sidebarOpen}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[#e8efe9] text-[#234536] hover:bg-[#dce8de]"
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </button>
        <Link to="/" onClick={() => setOpenPath(null)} aria-label="Factura GCFI Telecom — Tableau de bord" className="flex min-w-0 flex-1 items-center">
          <AppBrand />
        </Link>
        {reminderButton}
      </header>

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Fermer le menu"
          tabIndex={-1}
          onClick={closeMenu}
          className="fixed inset-0 z-40 cursor-default bg-black/50 lg:hidden"
        />
      )}

      <aside
        id="app-sidebar"
        onKeyDown={(event) => { if (sidebarOpen && event.key === 'Escape') closeMenu() }}
        className={`fixed inset-y-0 left-0 z-50 flex min-h-0 w-[min(19rem,calc(100%-1.5rem))] shrink-0 flex-col overflow-hidden border-r border-stone-200 bg-[#fffefc] text-stone-800 transition-transform duration-200 lg:visible lg:sticky lg:inset-y-auto lg:top-3 lg:z-auto lg:my-3 lg:ml-3 lg:h-[calc(100dvh-1.5rem)] lg:w-[244px] lg:self-start lg:rounded-[22px] lg:border lg:translate-x-0 ${
          sidebarOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 px-4 py-3.5">
          <Link to="/" onClick={() => setOpenPath(null)} aria-label="Factura GCFI Telecom — Tableau de bord" className="flex min-w-0 items-center gap-2.5">
            <AppBrand />
          </Link>
          <div className="flex items-center gap-1">
            <span className="hidden lg:block">{reminderButton}</span>
            <button
              ref={closeMenuButton}
              type="button"
              onClick={closeMenu}
              aria-label="Fermer le menu"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-stone-900 lg:hidden"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        </header>

        <nav aria-label="Navigation principale" className="sidebar-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain px-2.5 py-2.5">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpenPath(null)}
              className={({ isActive }) =>
                `flex min-h-9 shrink-0 items-center gap-2.5 rounded-lg border-l-2 px-2.5 py-1.5 text-sm transition-colors ${
                  isActive
                    ? 'border-brand-red bg-red-50 font-semibold text-brand-red'
                    : 'border-transparent font-medium text-stone-700 hover:bg-stone-100 hover:text-brand-black'
                }`
              }
            >
              {item.icon && <item.icon className="h-4 w-4 shrink-0" />}
              <span className="min-w-0 flex-1">{item.label}</span>
              {item.to === '/approvals' && (approvalsCount ?? 0) > 0 && (
                <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-xs font-semibold text-brand-red"
                  aria-label={`${approvalsCount} en attente`}>
                  {(approvalsCount ?? 0) > 99 ? '99+' : approvalsCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <footer className="flex max-h-[53dvh] shrink-0 flex-col border-t border-stone-200 bg-[#faf9f7]">
          <div className="sidebar-scroll min-h-0 space-y-2 overflow-y-auto overscroll-contain px-3 pb-2 pt-3">
            {userProfile && (
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-red-50 text-sm font-bold text-brand-red" aria-hidden="true">
                    {(userProfile.fullName.trim() || userProfile.email).slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-brand-black" title={userProfile.fullName}>{userProfile.fullName}</p>
                    <p className="truncate text-xs text-stone-600" title={userProfile.email}>{userProfile.email}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-stone-200/70 px-1.5 py-0.5 text-[11px] font-medium text-stone-700">
                    {ROLE_LABELS[userProfile.role]}
                  </span>
                </div>
                {role && <PushSettings key={userProfile.id} userId={userProfile.id} />}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium">
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${
                  online ? 'bg-green-500' : 'bg-amber-500'
                }`}
              />
              <span className="text-stone-800">
                {online ? 'En ligne' : 'Hors ligne'}
              </span>
              {(pendingCount ?? 0) > 0 && <span className="text-amber-800">{pendingCount} à synchroniser</span>}
            </div>

            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={!online || isSyncing}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={14} aria-hidden="true" className={isSyncing ? 'animate-spin' : ''} />
              {isSyncing ? 'Synchronisation…' : 'Synchroniser'}
            </button>
          </div>
          <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-red px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-red-800"
            >
              <LogOut size={14} aria-hidden="true" />
              Déconnexion
            </button>
          </div>
        </footer>
      </aside>

      <main className={`min-h-0 min-w-0 flex-1 px-4 pb-6 pt-4 sm:p-6 lg:p-8 ${location.pathname === '/' ? 'bg-brand-gray' : 'bg-[#f1efeb]'}`}>
        <dialog
          ref={reminderDialog}
          aria-labelledby="reminder-heading"
          onCancel={event => { event.preventDefault(); closePanel() }}
          className="fixed inset-y-0 left-auto right-0 m-0 ml-auto h-full max-h-full w-full max-w-md border-0 bg-white p-0 shadow-2xl backdrop:bg-black/40"
        >
          <div className="flex h-full min-h-0 flex-col">
            <header className="flex items-center gap-3 border-b border-gray-200 p-5">
              <span className="rounded-xl bg-red-50 p-2.5 text-brand-red"><Bell size={20} /></span>
              <h2 id="reminder-heading" className="flex-1 text-lg font-bold">Rappels non lus <span className="text-sm font-medium text-gray-500">({unread.length})</span></h2>
              <button type="button" title="Fermer" aria-label="Fermer" className="rounded-lg p-2 text-gray-600 hover:bg-gray-100" onClick={closePanel}><X size={18} /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto"><ReminderList rows={unread} markRead={markRead} close={closePanel} /></div>
            <footer className="border-t border-gray-200 p-5"><Link to="/reminders" className="block rounded-lg bg-brand-black px-4 py-3 text-center text-sm font-semibold text-white hover:bg-gray-800" onClick={() => { closePanel(); setOpenPath(null) }}>Tous les rappels</Link></footer>
          </div>
        </dialog>
        <div className="mx-auto w-full max-w-[1440px] [overflow-wrap:anywhere]"><Outlet /></div>
      </main>

      {helpAvailable && (
        <FacturaHelp
          role={role}
          dialogRef={helpDialog}
          onOpen={() => selectPanel('help')}
          onClose={closePanel}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed left-4 right-4 top-[calc(max(0.5rem,env(safe-area-inset-top))+3.5rem)] z-[60] rounded px-4 py-3 text-sm font-semibold text-white shadow-lg sm:left-auto sm:max-w-sm lg:top-4 ${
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
          <div className="w-full max-w-sm ui-modal">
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
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLogoutConfirm(false)
                  closePanel()
                  void signOut()
                }}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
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
