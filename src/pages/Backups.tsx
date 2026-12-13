import { Download, Upload, HardDrive } from 'lucide-react'
import { useState } from 'react'
import type { ChangeEvent } from 'react'
import PageTitle from '../components/PageTitle'
import { useConfirmation } from '../hooks/useConfirmation'
import { db } from '../db/db'
import type { SyncStatus } from '../db/db'
import { createBackup, downloadBackup, restoreBackup } from '../lib/backup'
import { canExportData, canResetDatabase } from '../lib/permissions'
import { resetDemoDatabase } from '../lib/reset'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'
type Message = {
  type: 'success' | 'error'
  text: string
}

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

export default function Backups() {
  const { confirm, confirmationModal } = useConfirmation()
  const role = useAuthStore(state => state.userProfile?.disabled ? null : state.userProfile?.role ?? null)
  const mayExport = canExportData(role)
  const mayReset = canResetDatabase(role)
  const [message, setMessage] = useState<Message | null>(null)
  async function handleExport() {
    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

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

    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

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
    if (!mayExport) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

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
        !await confirm({
      title: "Purger les éléments supprimés",
      message: `Purger définitivement ${total} élément(s) supprimé(s) de cet appareil ? Cette action est irréversible.`,
      confirmLabel: "Purger",
      variant: "danger",
    })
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

    if (!mayReset) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    if (
      !await confirm({
      title: "Réinitialiser la base de démonstration",
      message: 'Réinitialiser la base de démonstration ? Toutes les factures, proformas, clients et produits seront effacés de cet appareil ET de Supabase. Cette action est irréversible.',
      confirmLabel: "Réinitialiser",
      variant: "danger",
    })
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

  return (
    <div className="space-y-4">
      <PageTitle icon={HardDrive}>Sauvegardes</PageTitle>
      {mayExport && (
        <section className="ui-card p-5 sm:p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-brand-black">
                Sauvegardes et maintenance
              </h2>
              <p className="mt-1 max-w-xl text-sm text-gray-500">
                Exportez une copie JSON de vos données locales ou restaurez une
                sauvegarde par identifiant.
              </p>
              {message && (
                <p
                  role="status"
                  className={`mt-3 text-sm ${
                    message.type === 'success'
                      ? 'text-green-700'
                      : 'text-brand-red'
                  }`}
                >
                  {message.text}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-brand-black shadow-sm hover:bg-gray-50"
              >
                <Download aria-hidden="true" className="h-4 w-4" />
                Exporter les données
              </button>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-red bg-white px-4 py-2 text-sm font-semibold text-brand-red shadow-sm hover:bg-brand-red hover:text-white">
                <Upload aria-hidden="true" className="h-4 w-4" />
                Importer
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(event) => void handleImport(event)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-gray-100 pt-4 text-xs">
            <button
              type="button"
              onClick={() => void handlePurge()}
              className="font-medium text-gray-500 hover:text-brand-black hover:underline"
            >
              Purger les éléments supprimés
            </button>

            {mayReset && (
              <button
                type="button"
                onClick={() => void handleReset()}
                className="font-medium text-brand-red hover:underline"
              >
                Réinitialiser la base de démonstration
              </button>
            )}
          </div>
        </section>
      )}
      {confirmationModal}
    </div>
  )
}