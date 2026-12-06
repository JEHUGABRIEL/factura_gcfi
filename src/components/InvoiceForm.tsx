import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import Autocomplete from './Autocomplete'
import type { AutocompleteOption } from './Autocomplete'
import ClientFormModal from './ClientFormModal'
import { db, uuid } from '../db/db'
import type { Invoice, InvoiceLine } from '../db/db'
import { formatAmount } from '../lib/format'
import { nextInvoiceNumber } from '../lib/invoices'
import { computeTotals, toNumber } from '../lib/totals'

type LineState = {
  key: string
  productId: string
  description: string
  quantity: string
  unitPrice: string
}

type Props = {
  /** Facture à modifier, ou undefined pour une création. */
  invoice?: Invoice
}

const inputClass =
  'rounded border border-gray-300 bg-brand-white px-2 py-1 text-sm text-brand-black outline-none focus:border-brand-red'

function todayISO(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 10)
}

function newLine(): LineState {
  return {
    key: uuid(),
    productId: '',
    description: '',
    quantity: '1',
    unitPrice: '',
  }
}

export default function InvoiceForm({ invoice }: Props) {
  const navigate = useNavigate()

  const clients = useLiveQuery(async () => {
    const rows = await db.clients.orderBy('name').toArray()
    return rows.filter((client) => !client.deletedAt)
  }, [])
  const products = useLiveQuery(async () => {
    const rows = await db.products.orderBy('name').toArray()
    return rows.filter((product) => !product.deletedAt)
  }, [])

  const [clientId, setClientId] = useState(invoice?.clientId ?? '')
  const [isClientFormOpen, setIsClientFormOpen] = useState(false)
  const [date, setDate] = useState(invoice?.date ?? todayISO())
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? '')
  const [lines, setLines] = useState<LineState[]>(() =>
    invoice && invoice.lines.length > 0
      ? invoice.lines.map((line) => ({
          key: uuid(),
          productId: line.productId ?? '',
          description: line.description,
          quantity: String(line.quantity),
          unitPrice: String(line.unitPrice),
        }))
      : [newLine()],
  )
  const [discountInput, setDiscountInput] = useState(
    invoice && invoice.discount ? String(invoice.discount) : '',
  )
  // 0 % par défaut : la TVA reste saisissable quand elle s'applique.
  const [vatRateInput, setVatRateInput] = useState(
    invoice ? String(invoice.vatRate ?? 0) : '0',
  )
  const [notes, setNotes] = useState(invoice?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totals = useMemo(
    () => computeTotals(lines, discountInput, vatRateInput),
    [lines, discountInput, vatRateInput],
  )

  const clientOptions: AutocompleteOption[] = useMemo(() => {
    const options = (clients ?? []).flatMap((client) =>
      client.id
        ? [{ id: client.id, label: client.name, hint: client.phone }]
        : [],
    )

    // Le client d'une facture existante peut avoir été supprimé : il n'est
    // alors plus dans la liste, mais le champ doit continuer d'afficher le
    // client figé dans le snapshot (sinon l'édition semble sans client).
    if (
      invoice &&
      invoice.clientId &&
      !options.some((option) => option.id === invoice.clientId)
    ) {
      options.push({
        id: invoice.clientId,
        label: invoice.clientSnapshot.name,
        hint: invoice.clientSnapshot.phone,
      })
    }

    return options
  }, [clients, invoice])

  const productOptions: AutocompleteOption[] = (products ?? []).flatMap(
    (product) => (product.id ? [{ id: product.id, label: product.name }] : []),
  )

  function updateLine(key: string, changes: Partial<LineState>) {
    setLines((previous) =>
      previous.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    )
  }

  function handleProductSelect(key: string, productId: string) {
    const product = products?.find((item) => item.id === productId)
    if (!product) {
      updateLine(key, { productId: '' })
      return
    }

    updateLine(key, {
      productId,
      description: product.name,
      unitPrice: String(product.unitPrice),
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const selectedClient = clients?.find((item) => item.id === clientId)
    // Un client supprimé (soft-delete) n'est plus proposé dans la liste, mais
    // une facture existante doit rester modifiable : on retombe sur son
    // snapshot, qui a valeur de référence sur le document.
    const client =
      selectedClient ??
      (invoice && invoice.clientId === clientId
        ? invoice.clientSnapshot
        : undefined)

    if (!client?.id) {
      setError('Sélectionnez un client.')
      return
    }

    if (lines.length === 0) {
      setError('Ajoutez au moins une ligne.')
      return
    }

    const hasInvalidLine = lines.some(
      (line) => !line.description.trim() || !(toNumber(line.quantity) > 0),
    )
    if (hasInvalidLine) {
      setError(
        'Chaque ligne doit avoir une description et une quantité supérieure à 0.',
      )
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()

      const invoiceLines: InvoiceLine[] = totals.computedLines.map((line) => ({
        productId: line.productId || undefined,
        description: line.description.trim(),
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        total: line.total,
      }))

      const common = {
        clientId: client.id,
        clientSnapshot: { ...client },
        date,
        dueDate: dueDate || undefined,
        lines: invoiceLines,
        subtotal: totals.subtotal,
        discount: totals.discount,
        vatRate: totals.vatRate,
        vatAmount: totals.vatAmount,
        total: totals.total,
        notes: notes.trim() || undefined,
        updatedAt: now,
        syncStatus: 'pending' as const,
      }

      if (invoice?.id) {
        const updated: Invoice = {
          ...invoice,
          ...common,
          status: invoice.status,
        }
        await db.invoices.put(updated)
        navigate(`/invoices/${invoice.id}`)
      } else {
        const created: Invoice = {
          ...common,
          id: uuid(),
          // Le numéro suit la date d'émission saisie, pas la date du jour.
          number: await nextInvoiceNumber(date),
          // Pas encore de sélection à l'écran : une nouvelle pièce est une
          // facture définitive pour un client du carnet.
          documentType: 'invoice',
          clientType: 'registered',
          status: 'draft',
          createdAt: now,
        }
        await db.invoices.put(created)
        navigate('/invoices')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand-black">
          {invoice ? `Modifier la facture ${invoice.number}` : 'Nouvelle facture'}
        </h1>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() =>
              navigate(invoice?.id ? `/invoices/${invoice.id}` : '/invoices')
            }
            className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-brand-red">{error}</p>}

      <section className="rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Client
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <label className="mb-1 block text-sm font-medium text-brand-black">
              Client *
            </label>
            <Autocomplete
              options={clientOptions}
              value={clientId}
              onChange={setClientId}
              placeholder="Rechercher un client…"
            />
          </div>
          <button
            type="button"
            onClick={() => setIsClientFormOpen(true)}
            className="rounded border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red hover:text-white"
          >
            Nouveau client
          </button>
        </div>
      </section>

      <section className="rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Dates
        </h2>
        <div className="flex flex-wrap gap-4">
          <div>
            <label
              htmlFor="invoice-date"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Date d&apos;émission
            </label>
            <input
              id="invoice-date"
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label
              htmlFor="invoice-due-date"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Date d&apos;échéance
            </label>
            <input
              id="invoice-due-date"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </section>

      <section className="rounded border border-gray-200 bg-brand-white p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-black">
            Lignes
          </h2>
          <button
            type="button"
            onClick={() => setLines((previous) => [...previous, newLine()])}
            className="rounded border border-gray-300 px-3 py-1 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            Ajouter une ligne
          </button>
        </div>

        {/* Pas d'overflow ici : les listes d'autocomplétion seraient rognées. */}
        <div>
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
              <tr>
                <th className="px-2 py-2 font-semibold">Produit</th>
                <th className="px-2 py-2 font-semibold">Description</th>
                <th className="px-2 py-2 font-semibold">Qté</th>
                <th className="px-2 py-2 font-semibold">Prix unitaire</th>
                <th className="px-2 py-2 font-semibold">Total</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {totals.computedLines.map((line) => (
                <tr key={line.key} className="align-top">
                  <td className="w-56 px-2 py-2">
                    <Autocomplete
                      options={productOptions}
                      value={line.productId}
                      onChange={(productId) =>
                        handleProductSelect(line.key, productId)
                      }
                      placeholder="Produit…"
                    />
                  </td>
                  <td className="min-w-48 px-2 py-2">
                    <input
                      value={line.description}
                      onChange={(event) =>
                        updateLine(line.key, {
                          description: event.target.value,
                        })
                      }
                      className={`${inputClass} w-full`}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={line.quantity}
                      onChange={(event) =>
                        updateLine(line.key, { quantity: event.target.value })
                      }
                      className={`${inputClass} w-20`}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={line.unitPrice}
                      onChange={(event) =>
                        updateLine(line.key, { unitPrice: event.target.value })
                      }
                      className={`${inputClass} w-32`}
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-brand-black">
                    {formatAmount(line.total)}
                  </td>
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setLines((previous) =>
                          previous.filter((item) => item.key !== line.key),
                        )
                      }
                      className="text-sm font-medium text-brand-red hover:underline"
                    >
                      Supprimer la ligne
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Notes
          </h2>
          <textarea
            rows={8}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Conditions de paiement, informations complémentaires…"
            className={`${inputClass} w-full`}
          />
        </section>

        <section className="rounded border border-gray-200 bg-brand-white p-4">
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-brand-black">
            Totaux
          </h2>
          <dl className="space-y-3 text-sm text-brand-black">
            <div className="flex items-center justify-between">
              <dt>Sous-total</dt>
              <dd>{formatAmount(totals.subtotal)}</dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt>Remise (FCFA)</dt>
              <dd>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discountInput}
                  onChange={(event) => setDiscountInput(event.target.value)}
                  className={`${inputClass} w-32 text-right`}
                />
              </dd>
            </div>

            <div className="flex items-center justify-between gap-4">
              <dt>TVA (%)</dt>
              <dd>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={vatRateInput}
                  onChange={(event) => setVatRateInput(event.target.value)}
                  className={`${inputClass} w-20 text-right`}
                />
              </dd>
            </div>

            <div className="flex items-center justify-between">
              <dt>Montant TVA</dt>
              <dd>{formatAmount(totals.vatAmount)}</dd>
            </div>

            <div className="flex items-center justify-between border-t border-gray-200 pt-3 text-base font-bold">
              <dt>Total général</dt>
              <dd>{formatAmount(totals.total)}</dd>
            </div>
          </dl>
        </section>
      </div>

      {isClientFormOpen && (
        <ClientFormModal
          client={null}
          onClose={() => setIsClientFormOpen(false)}
          onSaved={(client) => {
            if (client.id) setClientId(client.id)
          }}
        />
      )}
    </form>
  )
}
