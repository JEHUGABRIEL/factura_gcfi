import TableActions from '../components/TableActions'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import PageTitle from '../components/PageTitle'
import { Users as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Plus, Trash2, Upload } from 'lucide-react'
import ClientFormModal from '../components/ClientFormModal'
import CatalogImportModal from '../components/CatalogImportModal'
import ConfirmModal from '../components/ConfirmModal'
import { company } from '../config/company'
import { db } from '../db/db'
import type { Client } from '../db/db'
import { groupClientDuplicates } from '../lib/clientDuplicates'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

export default function Clients() {
  const clients = useLiveQuery(async () => {
    const rows = await db.clients.orderBy('name').toArray()
    return rows.filter((client) => !client.deletedAt)
  }, [])

  const [search, setSearch] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editing, setEditing] = useState<Client | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null)
  const [reportOpen, setReportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const role = useAuthStore((state) => state.userProfile?.role)

  function openCreate() {
    setEditing(null)
    setIsFormOpen(true)
  }

  function openEdit(client: Client) {
    setEditing(client)
    setIsFormOpen(true)
  }

  function closeForm() {
    setIsFormOpen(false)
    setEditing(null)
  }

  async function handleDelete() {
    const client = deleteTarget
    if (!client?.id) return

    try {
      // Suppression douce : la ligne reste en local pour être poussée
      // vers Supabase (sinon elle réapparaîtrait au prochain pull).
      await db.clients.update(client.id, {
        deletedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
      setDeleteTarget(null)
    } catch (err) {
      showToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Suppression impossible.',
      })
    }
  }

  // Le signalement reprend les doublons détectés sur cet appareil.
  const duplicateGroups = groupClientDuplicates(clients ?? [])
  const reportBody = duplicateGroups
    .map(
      (group) =>
        `- ${group.clients
          .map(
            (item) =>
              `${item.name}${item.phone ? ` (${item.phone})` : ''}`,
          )
          .join(' / ')}`,
    )
    .join('\n')
  const reportMailto = `mailto:${company.email}?subject=${encodeURIComponent(
    'Doublons de clients à vérifier',
  )}&body=${encodeURIComponent(
    `Bonjour,\n\nDoublons détectés dans le carnet clients :\n${reportBody}\n`,
  )}`

  const term = search.trim().toLowerCase()
  const visibleClients = (clients ?? []).filter(
    (client) =>
      !term ||
      client.name.toLowerCase().includes(term) ||
      (client.phone ?? '').toLowerCase().includes(term),
  )

  const pagination = usePagination(visibleClients, search)

  return (
    <div>
      <header className="mb-4">
        <PageTitle icon={TitleIcon}>Clients</PageTitle>
      </header>
      <div className="list-toolbar">
        <input type="search" value={search} onChange={event => setSearch(event.target.value)}
          aria-label="Rechercher un client par nom ou téléphone" placeholder="Rechercher par nom ou téléphone" className="list-search" />
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {role === 'secretary' && (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="min-h-11 rounded-lg border border-gray-300 bg-brand-white px-3 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
            >
              Signaler un doublon
            </button>
          )}
          <button type="button" onClick={() => setImportOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-brand-white px-3 py-2 text-sm font-medium hover:bg-brand-gray">
            <Upload size={16} aria-hidden="true" /> Importer
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="list-create"
          >
            <Plus aria-hidden="true" className="h-4 w-4 shrink-0" />
            Nouveau client
          </button>
        </div>
      </div>

      <div className="overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Nom</th>
              <th scope="col" className="px-4 py-3 font-semibold">Téléphone</th>
              <th scope="col" className="px-4 py-3 font-semibold">Email</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {clients === undefined && (
              <tr role="row">
                <td role="cell" colSpan={4} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {clients !== undefined && visibleClients.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={4} className="px-4 py-6 text-center text-gray-500">
                  Aucun client pour le moment.
                </td>
              </tr>
            )}

            {pagination.items.map((client) => (
              <tr role="row"
                key={client.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td role="cell" data-label="Nom" className="px-4 py-3 font-medium">
                  <Link
                    to={`/clients/${client.id}`}
                    className="hover:text-brand-red hover:underline"
                  >
                    {client.name}
                  </Link>
                </td>
                <td role="cell" data-label="Téléphone" className="px-4 py-3">{client.phone ?? '—'}</td>
                <td role="cell" data-label="Email" className="px-4 py-3">{client.email ?? '—'}</td>
                <td role="cell" data-label="Actions" className="whitespace-nowrap px-4 py-3 text-right">
                  <TableActions>
                    <button
                      type="button"
                      onClick={() => openEdit(client)}
                      aria-label={`Modifier ${client.name}`}
                      title="Modifier"
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(client)}
                      aria-label={`Supprimer ${client.name}`}
                      title="Supprimer"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-brand-red transition-colors hover:bg-red-50"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </TableActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...pagination} />

      {importOpen && <CatalogImportModal kind="clients" onClose={() => setImportOpen(false)} />}

      {isFormOpen && (
        <ClientFormModal client={editing} onClose={closeForm} />
      )}

      {reportOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg ui-modal">
            <h2 className="mb-2 text-xl font-bold text-brand-black">
              Signaler un doublon
            </h2>
            <p className="mb-4 text-sm text-gray-600">
              Le signalement ouvre un email à l’administrateur pour vérification.
            </p>

            {duplicateGroups.length === 0 ? (
              <p className="mb-4 text-sm text-brand-black">
                Aucun doublon détecté sur cet appareil.
              </p>
            ) : (
              <ul className="mb-4 max-h-64 space-y-2 overflow-y-auto text-sm text-brand-black">
                {duplicateGroups.map((group) => (
                  <li key={group.key} className="rounded border border-gray-200 p-3">
                    <p className="text-xs uppercase tracking-wide text-gray-500">
                      {group.reason === 'phone'
                        ? 'Même téléphone'
                        : 'Même nom'}
                    </p>
                    <p className="mt-1">
                      {group.clients
                        .map(
                          (item) =>
                            `${item.name}${item.phone ? ` (${item.phone})` : ''}`,
                        )
                        .join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
              >
                Fermer
              </button>
              <a
                href={reportMailto}
                className={`rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 ${
                  duplicateGroups.length === 0 ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                Envoyer le signalement
              </a>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer le client"
        message={`Supprimer le client « ${deleteTarget?.name ?? ''} » ? Cette action masque la fiche de cet appareil et sera propagée à la synchronisation.`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
