import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import Autocomplete from './Autocomplete'
import type { AutocompleteOption } from './Autocomplete'
import ClientFormModal from './ClientFormModal'
import { company } from '../config/company'
import { db, uuid } from '../db/db'
import type {
  ClientType,
  DocumentType,
  Invoice,
  InvoiceLine,
} from '../db/db'
import {
  buildClientIdentity,
  diffInvoice,
  formatShortDate,
} from '../lib/document'
import { formatAmount } from '../lib/format'
import { logInvoiceAction } from '../lib/history'
import { canCreateInvoice, canEditInvoice } from '../lib/permissions'
import { nextInvoiceNumber } from '../lib/invoices'
import { FALLBACK_ROLE } from '../lib/roles'
import { showToast } from '../lib/toast'
import { computeTotals, toNumber } from '../lib/totals'
import { useAuthStore } from '../store/auth'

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
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const allowed = invoice ? canEditInvoice(invoice, role) : canCreateInvoice()

  useEffect(() => {
    if (!allowed) {
      showToast({ type: 'error', message: 'Action non autorisée' })
    }
  }, [allowed])

  const clients = useLiveQuery(async () => {
    const rows = await db.clients.orderBy('name').toArray()
    return rows.filter((client) => !client.deletedAt)
  }, [])
  const products = useLiveQuery(async () => {
    const rows = await db.products.orderBy('name').toArray()
    return rows.filter((product) => !product.deletedAt)
  }, [])

  const [documentType, setDocumentType] = useState<DocumentType>(
    invoice?.documentType ?? 'invoice',
  )
  const [clientType, setClientType] = useState<ClientType>(
    invoice?.clientType ?? 'registered',
  )
  const [clientId, setClientId] = useState(invoice?.clientId ?? '')
  const [walkinName, setWalkinName] = useState(invoice?.walkinClient?.name ?? '')
  const [walkinPhone, setWalkinPhone] = useState(
    invoice?.walkinClient?.phone ?? '',
  )
  const [walkinNif, setWalkinNif] = useState(invoice?.walkinClient?.nif ?? '')
  const [isClientFormOpen, setIsClientFormOpen] = useState(false)
  const [date, setDate] = useState(invoice?.date ?? todayISO())
  const [dueDate, setDueDate] = useState(invoice?.dueDate ?? '')
  const [objectLabel, setObjectLabel] = useState(invoice?.objectLabel ?? '')
  const [reference, setReference] = useState(invoice?.reference ?? '')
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
  // TVA vide par défaut : le document reste 100 % HT tant qu'aucun taux
  // n'est saisi (plus de 19 % imposé).
  const [vatRateInput, setVatRateInput] = useState(
    invoice?.vatRate ? String(invoice.vatRate) : '',
  )
  const [notes, setNotes] = useState(invoice?.notes ?? '')
  const [paymentMethod, setPaymentMethod] = useState(
    invoice?.paymentMethod ?? company.defaultPaymentMethod,
  )
  const [paymentDetails, setPaymentDetails] = useState(
    invoice?.paymentDetails ?? company.defaultPaymentDetails,
  )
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

    if (!allowed) {
      showToast({ type: 'error', message: 'Action non autorisée' })
      return
    }

    const selectedClient = clients?.find((item) => item.id === clientId)
    // Un client supprimé (soft-delete) n'est plus proposé dans la liste, mais
    // une facture existante doit rester modifiable : on retombe sur son
    // snapshot, qui a valeur de référence sur le document.
    const registeredClient =
      selectedClient ??
      (invoice && invoice.clientId === clientId
        ? invoice.clientSnapshot
        : undefined)

    if (clientType === 'registered' && !registeredClient?.id) {
      setError('Sélectionnez un client.')
      return
    }

    if (clientType === 'walkin' && !walkinName.trim()) {
      setError('Renseignez le nom du client de circonstance.')
      return
    }

    if (!objectLabel.trim()) {
      setError('Renseignez l’objet de la facture.')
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

      // Le document est figé sur l'identité au moment de l'émission : un
      // client de circonstance n'a pas de fiche, son snapshot est construit
      // à partir des champs saisis (voir `buildClientIdentity`).
      const identity = buildClientIdentity({
        clientType,
        walkin: { name: walkinName, phone: walkinPhone, nif: walkinNif },
        registered: registeredClient,
        createdAt: invoice?.clientSnapshot.createdAt ?? now,
      })

      const invoiceLines: InvoiceLine[] = totals.computedLines.map((line) => ({
        productId: line.productId || undefined,
        description: line.description.trim(),
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        total: line.total,
      }))

      const common = {
        documentType,
        clientType,
        clientId: identity.clientId,
        clientSnapshot: identity.clientSnapshot,
        walkinClient: identity.walkinClient,
        objectLabel: objectLabel.trim(),
        reference: reference.trim() || undefined,
        date,
        dueDate: dueDate || undefined,
        lines: invoiceLines,
        subtotal: totals.subtotal,
        discount: totals.discount,
        vatRate: totals.vatRate,
        vatAmount: totals.vatAmount,
        total: totals.total,
        notes: notes.trim() || undefined,
        paymentMethod: paymentMethod.trim() || undefined,
        paymentDetails: paymentDetails.trim() || undefined,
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
        const changes = diffInvoice(invoice, updated)
        if (Object.keys(changes).length > 0) {
          await logInvoiceAction(invoice.id, 'updated', changes)
        }
        navigate(`/invoices/${invoice.id}`)
      } else {
        const created: Invoice = {
          ...common,
          id: uuid(),
          // Le numéro suit la date d'émission saisie, pas la date du jour.
          number: await nextInvoiceNumber(date),
          status: 'draft',
          createdAt: now,
        }
        await db.invoices.put(created)
        if (created.id) await logInvoiceAction(created.id, 'created')
        navigate('/invoices')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }

  if (!allowed) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-brand-red">Action non autorisée.</p>
        <p className="text-sm text-gray-500">
          Cette facture est émise : seule une administratrice ou un
          administrateur peut la corriger.
        </p>
        <button
          type="button"
          onClick={() =>
            navigate(invoice?.id ? `/invoices/${invoice.id}` : '/invoices')
          }
          className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
        >
          Retour à la facture
        </button>
      </div>
    )
  }

  return (
    <>
      {/* Hors du <form> de la facture : un formulaire imbriqué soumettait
          aussi la facture en cours au moment d'enregistrer le client. */}
      {isClientFormOpen && (
        <ClientFormModal
          client={null}
          onClose={() => setIsClientFormOpen(false)}
          onSaved={(client) => {
            // Le client vient d'être écrit dans Dexie : on le sélectionne
            // directement, la liste des options se rafraîchit via useLiveQuery.
            if (client.id) setClientId(client.id)
          }}
        />
      )}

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
          Document
        </h2>
        <div className="flex flex-wrap gap-4">
          <div>
            <label
              htmlFor="invoice-document-type"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Type
            </label>
            <select
              id="invoice-document-type"
              value={documentType}
              onChange={(event) =>
                setDocumentType(event.target.value as DocumentType)
              }
              className={inputClass}
            >
              <option value="invoice">Facture</option>
              <option value="proforma">Proforma</option>
            </select>
          </div>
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
            <p className="mt-1 text-xs text-gray-500">
              Sur le document : {formatShortDate(date)}
            </p>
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
            <p className="mt-1 text-xs text-gray-500">
              {dueDate ? `Sur le document : ${formatShortDate(dueDate)}` : '—'}
            </p>
          </div>
          <div className="min-w-56 flex-1">
            <label
              htmlFor="invoice-reference"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Réf. <span className="font-normal text-gray-500">(facultatif)</span>
            </label>
            <input
              id="invoice-reference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="N°0073/D-GCFI/26"
              className={`${inputClass} w-full`}
            />
          </div>
        </div>

        <div className="mt-4">
          <label
            htmlFor="invoice-object"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Objet *
          </label>
          <input
            id="invoice-object"
            required
            value={objectLabel}
            onChange={(event) => setObjectLabel(event.target.value)}
            placeholder="Achat kit Starlink et abonnement internet"
            className={`${inputClass} w-full`}
          />
        </div>
      </section>

      <section className="rounded border border-gray-200 bg-brand-white p-4">
        <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Client
        </h2>

        <div className="mb-4 max-w-56">
          <label
            htmlFor="client-type"
            className="mb-1 block text-sm font-medium text-brand-black"
          >
            Type de client
          </label>
          <select
            id="client-type"
            value={clientType}
            onChange={(event) => setClientType(event.target.value as ClientType)}
            className={inputClass}
          >
            <option value="registered">Client enregistré</option>
            <option value="walkin">Client de circonstance</option>
          </select>
        </div>

        {clientType === 'registered' ? (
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
        ) : (
          <div className="flex flex-wrap gap-4">
            <div className="min-w-64 flex-1">
              <label
                htmlFor="walkin-name"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                Nom *
              </label>
              <input
                id="walkin-name"
                required
                value={walkinName}
                onChange={(event) => setWalkinName(event.target.value)}
                placeholder="KONAMNA Michel"
                className={`${inputClass} w-full`}
              />
            </div>
            <div>
              <label
                htmlFor="walkin-phone"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                Téléphone
              </label>
              <input
                id="walkin-phone"
                value={walkinPhone}
                onChange={(event) => setWalkinPhone(event.target.value)}
                placeholder="72 72 72 08"
                className={inputClass}
              />
            </div>
            <div>
              <label
                htmlFor="walkin-nif"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                NIF
              </label>
              <input
                id="walkin-nif"
                value={walkinNif}
                onChange={(event) => setWalkinNif(event.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        )}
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
        <section className="space-y-4 rounded border border-gray-200 bg-brand-white p-4">
          <div>
            <label
              htmlFor="invoice-notes"
              className="mb-2 block text-xs font-semibold uppercase tracking-wide text-brand-black"
            >
              Notes (NB)
            </label>
            <textarea
              id="invoice-notes"
              rows={5}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Le respect du mois de la maintenance est très important…"
              className={`${inputClass} w-full`}
            />
          </div>

          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
              Paiement
            </h2>
            <div className="flex flex-wrap gap-3">
              <div className="min-w-56 flex-1">
                <label
                  htmlFor="invoice-payment-method"
                  className="mb-1 block text-sm font-medium text-brand-black"
                >
                  Moyen de paiement
                </label>
                <select
                  id="invoice-payment-method"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  className={`${inputClass} w-full`}
                >
                  {Array.from(
                    new Set(
                      [...company.paymentMethods, paymentMethod].filter(
                        (method) => method && method.trim(),
                      ),
                    ),
                  ).map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="invoice-payment-details"
                  className="mb-1 block text-sm font-medium text-brand-black"
                >
                  Détails
                </label>
                <input
                  id="invoice-payment-details"
                  value={paymentDetails}
                  onChange={(event) => setPaymentDetails(event.target.value)}
                  placeholder="72727208"
                  className={inputClass}
                />
              </div>
            </div>
          </div>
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
              <dt>
                TVA (%)
                <span className="ml-1 text-xs font-normal text-gray-500">
                  vide = 0
                </span>
              </dt>
              <dd>
                <input
                  id="invoice-vat-rate"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="0"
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

    </form>
    </>
  )
}
