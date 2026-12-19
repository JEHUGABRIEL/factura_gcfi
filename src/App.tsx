import Reminders from './pages/Reminders'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import Layout from './components/Layout'
import MfaGate from './components/MfaGate'
import ActivityLog from './pages/ActivityLog'
import Approvals from './pages/Approvals'
import Backups from './pages/Backups'
import ClientDetail from './pages/ClientDetail'
import ClientMerge from './pages/ClientMerge'
import Clients from './pages/Clients'
import Dashboard from './pages/Dashboard'
import ForgotPassword from './pages/ForgotPassword'
import InvoiceDetail from './pages/InvoiceDetail'
import InvoiceEdit from './pages/InvoiceEdit'
import InvoiceNew from './pages/InvoiceNew'
import Invoices from './pages/Invoices'
import Loading from './pages/Loading'
import Login from './pages/Login'
import Mfa from './pages/Mfa'
import Products from './pages/Products'
import ResetPassword from './pages/ResetPassword'
import Security from './pages/Security'
import Users from './pages/Users'
import {
  canExportData,
  canAccessUsers,
  canMergeClients,
  canViewActivityLog,
  canViewApprovals,
} from './lib/permissions'
import type { UserRole } from './lib/roles'
import { syncPending } from './lib/sync'
import { useAuthStore } from './store/auth'
import { claimLocalWorkspace } from './db/db'
import { authDestination, authReturnState } from './lib/authDestination'

function RequireLogin() {
  const location = useLocation()
  const state = location.pathname === '/mfa'
    ? { returnTo: authDestination(location.state) }
    : authReturnState(location)
  return <Navigate to="/login" replace state={state} />
}

function LocalWorkspace({ userId }: { userId: string }) {
  const [access, setAccess] = useState<'loading' | 'allowed' | 'blocked' | 'error'>('loading')
  const signOut = useAuthStore(state => state.signOut)

  useEffect(() => {
    let active = true
    void claimLocalWorkspace(userId).then(
      allowed => { if (active) setAccess(allowed ? 'allowed' : 'blocked') },
      () => { if (active) setAccess('error') },
    )
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    if (access !== 'allowed') return
    const sync = () => { void syncPending().catch(console.error) }
    sync()
    window.addEventListener('online', sync)
    return () => window.removeEventListener('online', sync)
  }, [access])

  if (access === 'loading') return <Loading />
  if (access === 'allowed') return <Layout userId={userId} />
  return (
    <main className="ui-auth-screen">
      <section className="ui-auth-card space-y-4">
        <h1 className="text-xl font-bold">Accès aux données locales</h1>
        <p className="text-sm text-stone-700">
          {access === 'blocked'
            ? 'Ce profil de navigateur est associé à un autre compte Factura. Ouvrez Factura dans un profil de navigateur distinct pour utiliser ce compte.'
            : 'Impossible de vérifier le compte associé aux données locales. Rechargez la page pour réessayer.'}
        </p>
        <button type="button" className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white" onClick={() => void signOut()}>
          Se déconnecter
        </button>
      </section>
    </main>
  )
}

function AdminOnly({
  children,
  check = canViewActivityLog,
}: {
  children: ReactNode
  check?: (role: UserRole) => boolean
}) {
  const session = useAuthStore((state) => state.session)
  const userProfile = useAuthStore((state) => state.userProfile)
  const profileLoading = useAuthStore((state) => state.profileLoading)
  const profileUnavailable = useAuthStore((state) => state.profileUnavailable)
  const refreshProfile = useAuthStore((state) => state.refreshProfile)

  if (!session) return <RequireLogin />
  if (profileLoading) return <Loading />
  if (profileUnavailable) return (
    <section className="ui-card space-y-3 p-5">
      <p role="alert">Impossible de vérifier vos droits. Vérifiez la connexion puis réessayez.</p>
      <button type="button" className="rounded-lg border px-4 py-2 text-sm font-semibold" onClick={() => void refreshProfile()}>
        Réessayer
      </button>
    </section>
  )
  if (!userProfile || userProfile.disabled || !check(userProfile.role)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

function InitialPasswordGate({ children }: { children: ReactNode }) {
  const mustChangePassword = useAuthStore(state => state.userProfile?.mustChangePassword)
  if (mustChangePassword) return <ResetPassword initial />
  return <>{children}</>
}

function App() {
  const session = useAuthStore((state) => state.session)
  const loading = useAuthStore((state) => state.loading)
  const init = useAuthStore((state) => state.init)

  useEffect(() => init(), [init])

  return (
    <BrowserRouter>
      {loading ? (
        <Loading />
      ) : (
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route
            path="/mfa"
            element={session ? <Mfa /> : <RequireLogin />}
          />
          <Route
            path="/"
            element={
              session ? (
                <MfaGate>
                  <InitialPasswordGate>
                    <LocalWorkspace key={session.user.id} userId={session.user.id} />
                  </InitialPasswordGate>
                </MfaGate>
              ) : (
                <RequireLogin />
              )
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="reminders" element={<Reminders />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="invoices/new" element={<InvoiceNew />} />
            <Route path="invoices/:id" element={<InvoiceDetail />} />
            <Route path="invoices/:id/edit" element={<InvoiceEdit />} />
            <Route path="clients" element={<Clients />} />
            <Route
              path="clients/merge"
              element={
                <AdminOnly check={canMergeClients}>
                  <ClientMerge />
                </AdminOnly>
              }
            />
            <Route path="clients/:id" element={<ClientDetail />} />
            <Route path="products" element={<Products />} />
            <Route path="security/backups" element={<AdminOnly check={canExportData}><Backups /></AdminOnly>} />
            <Route
              path="activity"
              element={
                <AdminOnly>
                  <ActivityLog />
                </AdminOnly>
              }
            />
            <Route
              path="approvals"
              element={
                <AdminOnly check={canViewApprovals}>
                  <Approvals />
                </AdminOnly>
              }
            />
            <Route
              path="security"
              element={
                <AdminOnly>
                  <Security />
                </AdminOnly>
              }
            />
            <Route
              path="settings/mfa"
              element={
                <AdminOnly>
                  <Security />
                </AdminOnly>
              }
            />
            <Route
              path="users"
              element={
                <AdminOnly check={canAccessUsers}>
                  <Users />
                </AdminOnly>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  )
}

export default App
