import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { SyncStatus } from '../db/db'
import { createBackup, downloadBackup, restoreBackup } from '../lib/backup'
import { dashboardMetrics } from '../lib/dashboard'
import { formatAmount, formatDate } from '../lib/format'
import { STATUS_BADGE_CLASS, statusLabel } from '../lib/invoiceStatus'
import { resetDemoDatabase } from '../lib/reset'

type Message = {
  type: 'success' | 'error'
  text: string
}

/**
 * Sépare les suppressions déjà poussées vers Supabase (purgeables) de
 * celles encore en attente (à synchroniser d'abord).
 */
function splitDeletable(rows: { id?: string; syncStatus: SyncStatus }[]) {
  const ready: string[] = []
  let pending = 0

  for (const row of rows) {
    if (!row.id) continue
    if (row.syncStatus === 'pending') pending += 1
    else ready.push(row.id)
  }

  return { ready, pending }
}

export default function Dashboard() {
  const [message, setMessage] = useState<Message | null>(null)

  const data = useLiveQuery(async () => {
    const [invoices, clients] = await Promise.all([
      db.invoices.toArray(),
      db.clients.toArray(),
    ])

    const clientsCount = clients.filter((client) => !client.deletedAt).length

    // Ce tableau de bord parle de factures : les proformas sont des devis,
    // elles n'ont pas leur place dans les montants (voir dashboardMetrics).
    const latest = invoices
      .filter(
        (invoice) => !invoice.deletedAt && invoice.documentType !== 'proforma',
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)

    return {
      ...dashboardMetrics(invoices, new Date()),
      clientsCount,
      latest,
    }
  }, [])

  async function handleExport() {
    setMessage(null)
    try {
      downloadBackup(await createBackup())
      setMessage({ type: 'success', text: 'Sauvegarde exportée.' })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Export impossible.',
      })
    }
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setMessage(null)
    try {
      const counts = await restoreBackup(await file.text())
      setMessage({
        type: 'success',
        text: `${counts.clients} client(s), ${counts.products} produit(s) et ${counts.invoices} facture(s) importés.`,
      })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Import impossible.',
      })
    }
  }

  async function handlePurge() {
    setMessage(null)
    try {
      const [clientRows, productRows, invoiceRows] = await Promise.all([
        db.clients.where('deletedAt').above('').toArray(),
        db.products.where('deletedAt').above('').toArray(),
        db.invoices.where('deletedAt').above('').toArray(),
      ])

      const clients = splitDeletable(clientRows)
      const products = splitDeletable(productRows)
      const invoices = splitDeletable(invoiceRows)

      const total =
        clients.ready.length + products.ready.length + invoices.ready.length
      const pending = clients.pending + products.pending + invoices.pending

      if (pending > 0) {
        setMessage({
          type: 'error',
          text: `${pending} suppression(s) pas encore synchronisée(s) : lancez « Synchroniser maintenant » avant de purger, sinon la ligne reviendrait au prochain pull.`,
        })
        return
      }

      if (total === 0) {
        setMessage({ type: 'success', text: 'Aucun élément supprimé à purger.' })
        return
      }

      if (
        !window.confirm(
          `Purger définitivement ${total} élément(s) supprimé(s) de cet appareil ? Cette action est irréversible.`,
        )
      ) {
        return
      }

      await db.transaction(
        'rw',
        db.clients,
        db.products,
        db.invoices,
        async () => {
          await db.clients.bulkDelete(clients.ready)
          await db.products.bulkDelete(products.ready)
          await db.invoices.bulkDelete(invoices.ready)
        },
      )

      setMessage({ type: 'success', text: `${total} élément(s) purgé(s).` })
    } catch (err) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Purge impossible.',
      })
    }
  }

  async function handleReset() {
    setMessage(null)

    if (
      !window.confirm(
        'Réinitialiser la base de démonstration ? Toutes les factures, proformas, clients et produits seront effacés de cet appareil ET de Supabase. Cette action est irréversible.',
      )
    ) {
      return
    }

    try {
      const outcome = await resetDemoDatabase()

      if (!outcome.ok) {
        setMessage({
          type: 'error',
          text: outcome.message ?? 'Réinitialisation impossible.',
        })
        return
      }

      const { invoices, clients, products } = outcome.local
      setMessage({
        type: 'success',
        text: `Base réinitialisée : ${invoices} facture(s)/proforma(s), ${clients} client(s) et ${products} produit(s) supprimés${
          outcome.remoteCleared
            ? ', base Supabase vidée'
            : ' (Supabase non configuré : local uniquement)'
        }.`,
      })
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Réinitialisation impossible.',
      })
    }
  }

  if (!data) {
    return <p className="text-sm text-gray-500">Chargement…</p>
  }

  const cards = [
    {
      label: 'CA du mois (factures payées)',
      value: formatAmount(data.revenue),
      border: 'border-l-green-600',
    },
    {
      label: 'Impayés (factures envoyées + partielles)',
      value: formatAmount(data.unpaid),
      border: 'border-l-amber-500',
    },
    {
      label: 'Factures en cours (non payées)',
      value: String(data.openInvoices),
      border: 'border-l-brand-red',
    },
    {
      label: 'Proformas en attente',
      value: String(data.pendingProformas),
      border: 'border-l-brand-black',
    },
    {
      label: 'Clients',
      value: String(data.clientsCount),
      border: 'border-l-brand-black',
    },
  ]

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-brand-black">
        Tableau de bord
      </h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`rounded border border-l-4 border-gray-200 bg-brand-white p-4 ${card.border}`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-brand-black">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <section className="mt-8 overflow-hidden rounded border border-gray-200 bg-brand-white">
        <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-black">
            5 dernières factures
          </h2>
          <Link
            to="/invoices"
            className="text-xs font-medium text-brand-red hover:underline"
          >
            Toutes les factures
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
              <tr>
                <th className="px-4 py-2 font-semibold">Numéro</th>
                <th className="px-4 py-2 font-semibold">Client</th>
                <th className="px-4 py-2 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">Total</th>
                <th className="px-4 py-2 font-semibold">Statut</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {data.latest.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-gray-500"
                  >
                    Aucune facture pour le moment.
                  </td>
                </tr>
              )}

              {data.latest.map((invoice) => (
                <tr
                  key={invoice.id}
                  className="border-t border-gray-100 text-brand-black"
                >
                  <td className="whitespace-nowrap px-4 py-2 font-medium">
                    {invoice.number}
                  </td>
                  <td className="px-4 py-2">{invoice.clientSnapshot.name}</td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {formatDate(invoice.date)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2">
                    {formatAmount(invoice.total)}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={`inline-block rounded px-2 py-1 text-xs font-semibold ${STATUS_BADGE_CLASS[invoice.status]}`}
                    >
                      {statusLabel(invoice.status)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    <Link
                      to={`/invoices/${invoice.id}`}
                      className="font-medium text-brand-black hover:underline"
                    >
                      Voir
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8 rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Nettoyage
        </h2>
        <p className="mb-3 text-sm text-gray-500">
          Supprime définitivement de cet appareil les éléments déjà effacés et
          synchronisés. Les suppressions encore en attente doivent d'abord être
          envoyées à Supabase.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handlePurge()}
            className="rounded border border-brand-black px-4 py-2 text-sm font-semibold text-brand-black hover:bg-brand-gray"
          >
            Purger les éléments supprimés
          </button>

          <button
            type="button"
            onClick={() => void handleReset()}
            className="rounded border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red hover:text-white"
          >
            Réinitialiser la base de démonstration
          </button>
        </div>

        <p className="mt-3 text-xs text-gray-500">
          La réinitialisation efface factures, proformas, clients et produits,
          ici et dans Supabase : la base repart vide pour la vraie recette.
        </p>
      </section>

      <section className="mt-8 rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Sauvegarde
        </h2>
        <p className="mb-3 text-sm text-gray-500">
          Exportez une copie JSON de vos données locales, ou restaurez une
          sauvegarde (fusion par identifiant, les éléments repris repassent en
          attente de synchronisation).
        </p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="rounded bg-brand-black px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            Exporter les données
          </button>

          <label className="cursor-pointer rounded border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red hover:text-white">
            Importer une sauvegarde
            <input
              type="file"
              accept="application/json,.json"
              onChange={(event) => void handleImport(event)}
              className="hidden"
            />
          </label>
        </div>

        {message && (
          <p
            className={`mt-3 text-sm ${
              message.type === 'success' ? 'text-green-700' : 'text-brand-red'
            }`}
          >
            {message.text}
          </p>
        )}
      </section>
    </div>
  )
}
