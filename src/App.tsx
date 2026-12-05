import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Clients from './pages/Clients'
import Dashboard from './pages/Dashboard'
import InvoiceDetail from './pages/InvoiceDetail'
import InvoiceEdit from './pages/InvoiceEdit'
import InvoiceNew from './pages/InvoiceNew'
import Invoices from './pages/Invoices'
import Login from './pages/Login'
import Products from './pages/Products'
import { syncPending } from './lib/sync'
import { useAuthStore } from './store/auth'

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
        <div className="flex h-full items-center justify-center bg-brand-gray text-brand-black">
          Chargement…
        </div>
      ) : (
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={session ? <Layout /> : <Navigate to="/login" replace />}
          >
            <Route index element={<Dashboard />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="invoices/new" element={<InvoiceNew />} />
            <Route path="invoices/:id" element={<InvoiceDetail />} />
            <Route path="invoices/:id/edit" element={<InvoiceEdit />} />
            <Route path="clients" element={<Clients />} />
            <Route path="products" element={<Products />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  )
}

export default App
