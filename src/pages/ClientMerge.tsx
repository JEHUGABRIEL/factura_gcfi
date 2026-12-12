import PageTitle from '../components/PageTitle'
import { Combine as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import ConfirmModal from '../components/ConfirmModal'
import { db } from '../db/db'
import type { Client } from '../db/db'
import { groupClientDuplicates, oldestClient } from '../lib/clientDuplicates'
import type { DuplicateGroup } from '../lib/clientDuplicates'
import { mergeClients } from '../lib/clientMerge'
import type { MergeStore } from '../lib/clientMerge'
import { logInvoiceAction } from '../lib/history'
import { showToast } from '../lib/toast'

/**
 * Magasin de fusion branché sur Dexie : la réaffectation des factures et la
 * suppression douce des fiches partent à la synchronisation suivante.
 */
const store: MergeStore = {
  invoicesForClient: (clientId) =>
    db.invoices.where('clientId').equals(clientId).toArray(),
  updateInvoiceClient: (invoiceId, clientId) =>
    db.invoices.update(invoiceId, { clientId, syncStatus: 'pending' }),
  updateClient: (clientId, changes) => db.clients.update(clientId, changes),
  logMerge: (invoiceId, changes) =>
    logInvoiceAction(invoiceId, 'client_merged', changes),
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(date)
}

export default function ClientMerge() {
  const clients = useLiveQuery(async () => {
    const rows = await db.clients.orderBy('name').toArray()
    return rows.filter((client) => !client.deletedAt)
  }, [])

  const [masterByGroup, setMasterByGroup] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<{
    master: Client
    duplicates: Client[]
  } | null>(null)
  const [merging, setMerging] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const groups = groupClientDuplicates(clients ?? [])

  function masterOf(group: DuplicateGroup): Client {
    const chosen = group.clients.find(
      (client) => client.id === masterByGroup[group.key],
    )
    return chosen ?? oldestClient(group.clients) ?? group.clients[0]
  }

  function askMerge(group: DuplicateGroup) {
    const master = masterOf(group)
    setMessage(null)
    setPending({
      master,
      duplicates: group.clients.filter((client) => client.id !== master.id),
    })
  }

  async function handleMerge() {
    if (!pending) return
    setMerging(true)
    try {
      const result = await mergeClients(pending.master, pending.duplicates, store)
      setMessage(
        `Fusion terminée : ${result.mergedClients} fiche(s) supprimée(s), ${result.movedInvoices} facture(s) réaffectée(s) sur « ${pending.master.name} ».`,
      )
      setPending(null)
    } catch (err) {
      showToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Fusion impossible.',
      })
    } finally {
      setMerging(false)
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <PageTitle icon={TitleIcon}>
            Fusionner des doublons
          </PageTitle>
          <p className="mt-1 text-sm text-gray-600">
            Les factures des fiches fusionnées passent sur le client maître. Le
            client figé sur les factures déjà émises n’est pas modifié.
          </p>
        </div>
        <Link
          to="/clients"
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
        >
          Retour aux clients
        </Link>
      </div>

      {message && (
        <p className="mb-4 rounded border border-green-200 bg-green-50 px-4 py-3 text-sm text-brand-black">
          {message}
        </p>
      )}

      {clients === undefined && (
        <p className="text-sm text-gray-500">Chargement…</p>
      )}

      {clients !== undefined && groups.length === 0 && (
        <p className="ui-card px-4 py-6 text-center text-sm text-gray-500">
          Aucun doublon détecté dans le carnet clients.
        </p>
      )}

      <div className="space-y-4">
        {groups.map((group) => {
          const master = masterOf(group)
          return (
            <section
              key={group.key}
              className="ui-card p-4"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs uppercase tracking-wide text-gray-500">
                  {group.reason === 'phone'
                    ? 'Même téléphone'
                    : 'Même nom normalisé'}
                </p>
                <button
                  type="button"
                  onClick={() => askMerge(group)}
                  className="rounded-lg bg-brand-red px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Fusionner
                </button>
              </div>

              <ul className="space-y-2">
                {group.clients.map((client) => (
                  <li key={client.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded border border-gray-100 px-3 py-2 text-sm text-brand-black hover:bg-brand-gray">
                      <input
                        type="radio"
                        name={`master-${group.key}`}
                        checked={client.id === master.id}
                        onChange={() =>
                          setMasterByGroup((current) => ({
                            ...current,
                            [group.key]: client.id ?? '',
                          }))
                        }
                      />
                      <span className="font-medium">{client.name}</span>
                      <span className="text-gray-600">
                        {client.phone ?? 'sans téléphone'}
                      </span>
                      <span className="ml-auto text-xs text-gray-500">
                        créé le {formatDate(client.createdAt)}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>

      <ConfirmModal
        open={pending !== null}
        title="Fusionner les fiches clients"
        message={`Conserver « ${pending?.master.name ?? ''} » et fusionner ${pending?.duplicates.length ?? 0} fiche(s) ? Leurs factures seront réaffectées au client maître, puis les fiches seront supprimées.`}
        onClose={() => setPending(null)}
        onConfirm={() => void handleMerge()}
      />

      {merging && (
        <p className="mt-4 text-sm text-gray-600">Fusion en cours…</p>
      )}
    </div>
  )
}
