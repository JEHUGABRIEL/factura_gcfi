import Reminders from './pages/Reminders'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import MfaGate from './components/MfaGate'
import ActivityLog from './pages/ActivityLog'
import Approvals from './pages/Approvals'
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
  canManageUsers,
  canMergeClients,
  canViewActivityLog,
  canViewApprovals,
} from './lib/permissions'
import type { UserRole } from './lib/roles'
import { syncPending } from './lib/sync'
import { useAuthStore } from './store/auth'

function SuperadminOnly({ children }: { children: ReactNode }) {
  const session = useAuthStore((state) => state.session)
  const userProfile = useAuthStore((state) => state.userProfile)
  const profileLoading = useAuthStore((state) => state.profileLoading)

  if (!session) return <Navigate to="/login" replace />
  if (profileLoading) return <Loading />
  if (
    !userProfile ||
    userProfile.disabled ||
    !canManageUsers(userProfile.role)
  ) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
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

  if (!session) return <Navigate to="/login" replace />
  if (profileLoading) return <Loading />
  if (!userProfile || userProfile.disabled || !check(userProfile.role)) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}

function App() {
  const session = useAuthStore((state) => state.session)
  const loading = useAuthStore((state) => state.loading)
  const init = useAuthStore((state) => state.init)

  useEffect(() => init(), [init])

  // Synchronisation au démarrage et à chaque retour du réseau.
  useEffect(() => {
    if (!session) return

    void syncPending()

    function handleOnline() {
      void syncPending()
    }

    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [session])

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
            element={session ? <Mfa /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/"
            element={
              session ? (
                <MfaGate>
                  <Layout />
                </MfaGate>
              ) : (
                <Navigate to="/login" replace />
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
              path="users"
              element={
                <SuperadminOnly>
                  <Users />
                </SuperadminOnly>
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
