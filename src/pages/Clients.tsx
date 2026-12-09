import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import ClientFormModal from '../components/ClientFormModal'
import { db } from '../db/db'
import type { Client } from '../db/db'

const fieldClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

export default function Clients() {
  const clients = useLiveQuery(async () => {
    const rows = await db.clients.orderBy('name').toArray()
    return rows.filter((client) => !client.deletedAt)
  }, [])

  const [search, setSearch] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editing, setEditing] = useState<Client | null>(null)
  const [error, setError] = useState<string | null>(null)

  function openCreate() {
    setEditing(null)
    setError(null)
    setIsFormOpen(true)
  }

  function openEdit(client: Client) {
    setEditing(client)
    setError(null)
    setIsFormOpen(true)
  }

  function closeForm() {
    setIsFormOpen(false)
    setEditing(null)
  }

  async function handleDelete(client: Client) {
    if (!client.id) return
    if (!window.confirm(`Supprimer le client « ${client.name} » ?`)) return

    try {
      // Suppression douce : la ligne reste en local pour être poussée
      // vers Supabase (sinon elle réapparaîtrait au prochain pull).
      await db.clients.update(client.id, {
        deletedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.')
    }
  }

  const term = search.trim().toLowerCase()
  const visibleClients = (clients ?? []).filter(
    (client) =>
      !term ||
      client.name.toLowerCase().includes(term) ||
      (client.phone ?? '').toLowerCase().includes(term),
  )

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand-black">Clients</h1>
        <button
          type="button"
          onClick={openCreate}
          className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          Nouveau client
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Rechercher par nom ou téléphone"
        className={`${fieldClass} mb-4 max-w-sm`}
      />

      {error && <p className="mb-4 text-sm text-brand-red">{error}</p>}

      <div className="overflow-x-auto rounded border border-gray-200 bg-brand-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
            <tr>
              <th className="px-4 py-3 font-semibold">Nom</th>
              <th className="px-4 py-3 font-semibold">Téléphone</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {clients === undefined && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {clients !== undefined && visibleClients.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                  Aucun client pour le moment.
                </td>
              </tr>
            )}

            {visibleClients.map((client) => (
              <tr
                key={client.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td className="px-4 py-3 font-medium">
                  <Link
                    to={`/clients/${client.id}`}
                    className="hover:text-brand-red hover:underline"
                  >
                    {client.name}
                  </Link>
                </td>
                <td className="px-4 py-3">{client.phone ?? '—'}</td>
                <td className="px-4 py-3">{client.email ?? '—'}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => openEdit(client)}
                    className="mr-4 font-medium text-brand-black hover:underline"
                  >
                    Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(client)}
                    className="font-medium text-brand-red hover:underline"
                  >
                    Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isFormOpen && (
        <ClientFormModal client={editing} onClose={closeForm} />
      )}
    </div>
  )
}
