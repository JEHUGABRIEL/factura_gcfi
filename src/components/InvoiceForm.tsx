import PageTitle from './PageTitle'
import { FilePenLine as TitleIcon } from 'lucide-react'
import { reminderDays, reminderLabel, reminderSettings } from '../lib/reminders'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil } from 'lucide-react'
import Autocomplete from './Autocomplete'
import type { AutocompleteOption } from './Autocomplete'
import ClientFormModal from './ClientFormModal'
import DesignationAutocomplete from './DesignationAutocomplete'
import { company, paymentMethodOptions } from '../config/company'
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
import { supabase } from '../lib/supabase'
import {
  DRAFT_VERSION,
  clearInvoiceDraft,
  invoiceDraftKey,
  isDraftWorthSaving,
  readInvoiceDraft,
  writeInvoiceDraft,
} from '../lib/invoiceDraft'
import type { InvoiceDraft } from '../lib/invoiceDraft'
import { canCreateInvoice, canEditInvoice } from '../lib/permissions'
import { stageInvoiceTransition } from '../lib/invoiceWorkflow'
import { nextInvoiceNumber } from '../lib/invoices'
import { referenceFromInvoiceNumber } from '../lib/invoiceNumber'
import {
  CUSTOM_PAYMENT_METHOD_ID,
  isPaymentDetailsLocked,
  paymentMethodOption,
  paymentMethodOptionId,
} from '../lib/paymentMethods'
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

/**
 * Valeurs d'un formulaire vierge (ou de la facture éditée). Sert à la fois
 * d'état initial et de cible au bouton « Ignorer et repartir de zéro ».
 */
function initialFormValues(invoice?: Invoice) {
  return {
    documentType: invoice?.documentType ?? ('invoice' as DocumentType),
    clientType: invoice?.clientType ?? ('registered' as ClientType),
    clientId: invoice?.clientId ?? '',
    walkinName: invoice?.walkinClient?.name ?? '',
    walkinPhone: invoice?.walkinClient?.phone ?? '',
    walkinNif: invoice?.walkinClient?.nif ?? '',
    date: invoice?.date ?? todayISO(),
    dueDate: invoice?.dueDate ?? '',
    objectLabel: invoice?.objectLabel ?? '',
    reference: invoice?.reference ?? '',
    lines: (invoice && invoice.lines.length > 0
      ? invoice.lines.map((line) => ({
          key: uuid(),
          productId: line.productId ?? '',
          description: line.description,
          quantity: String(line.quantity),
          unitPrice: String(line.unitPrice),
        }))
      : [newLine()]) as LineState[],
    discount: invoice && invoice.discount ? String(invoice.discount) : '',
    vatRate: invoice?.vatRate ? String(invoice.vatRate) : '',
    notes: invoice?.notes ?? '',
    paymentMethod: invoice?.paymentMethod ?? company.defaultPaymentMethod,
    paymentDetails: invoice?.paymentDetails ?? company.defaultPaymentDetails,
  }
}

export default function InvoiceForm({ invoice }: Props) {
  const navigate = useNavigate()
  const userProfile = useAuthStore((state) => state.userProfile)
  const role = userProfile?.disabled ? null : (userProfile?.role ?? FALLBACK_ROLE)
  const allowed = invoice ? canEditInvoice(invoice, role) : canCreateInvoice()
  const canFinish = !invoice || invoice.status === 'draft' || invoice.status === 'rejected'
  const admin = role === 'admin' || role === 'superadmin'
  const canApproveImmediately = admin && (!invoice || invoice.status === 'draft')
  const [approveImmediately, setApproveImmediately] = useState(true)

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

  const draftKey = invoiceDraftKey(invoice?.id)
  // Lecture unique au montage : l'état démarre directement sur le brouillon
  // restauré, sans passer par un formulaire vide (ticket 74).
  const [restoredDraft, setRestoredDraft] = useState<InvoiceDraft | null>(() =>
    readInvoiceDraft(window.localStorage, draftKey),
  )
  const initial = useMemo(() => initialFormValues(invoice), [invoice])

  const [documentType, setDocumentType] = useState<DocumentType>(
    restoredDraft?.documentType ?? initial.documentType,
  )
  const [clientType, setClientType] = useState<ClientType>(
    restoredDraft?.clientType ?? initial.clientType,
  )
  const [clientId, setClientId] = useState(
    restoredDraft?.clientId ?? initial.clientId,
  )
  const [walkinName, setWalkinName] = useState(
    restoredDraft?.walkinName ?? initial.walkinName,
  )
  const [walkinPhone, setWalkinPhone] = useState(
    restoredDraft?.walkinPhone ?? initial.walkinPhone,
  )
  const [walkinNif, setWalkinNif] = useState(
    restoredDraft?.walkinNif ?? initial.walkinNif,
  )
  const [isClientFormOpen, setIsClientFormOpen] = useState(false)
  // La date est obligatoire : un brouillon sans date retombe sur celle du jour.
  const [date, setDate] = useState(restoredDraft?.date || initial.date)
  const [dueDate, setDueDate] = useState(
    restoredDraft?.dueDate ?? initial.dueDate,
  )
  const [remindersEnabled, setRemindersEnabled] = useState(restoredDraft?.remindersEnabled ?? invoice?.remindersEnabled ?? Boolean(dueDate))
  const [reminderOffsets, setReminderOffsets] = useState<number[]>(restoredDraft?.reminderOffsets ?? invoice?.reminderOffsets ?? [...reminderDays])
  const [objectLabel, setObjectLabel] = useState(
    restoredDraft?.objectLabel ?? initial.objectLabel,
  )
  const [reference, setReference] = useState(
    restoredDraft?.reference ?? initial.reference,
  )
  // Référence générée automatiquement à l'ouverture (ticket 84) : elle sert
  // aussi à ne pas conserver un brouillon juste pour elle.
  const [autoReference, setAutoReference] = useState('')
  const [referenceLocked, setReferenceLocked] = useState(true)
  const [lines, setLines] = useState<LineState[]>(
    restoredDraft?.lines ?? initial.lines,
  )
  const [discountInput, setDiscountInput] = useState(
    restoredDraft?.discount ?? initial.discount,
  )
  // TVA vide par défaut : le document reste 100 % HT tant qu'aucun taux
  // n'est saisi (plus de 19 % imposé).
  const [vatRateInput, setVatRateInput] = useState(
    restoredDraft?.vatRate ?? initial.vatRate,
  )
  const [notes, setNotes] = useState(restoredDraft?.notes ?? initial.notes)
  const [paymentMethod, setPaymentMethod] = useState(
    restoredDraft?.paymentMethod || initial.paymentMethod,
  )
  const [paymentDetails, setPaymentDetails] = useState(
    restoredDraft?.paymentDetails || initial.paymentDetails,
  )
  // Le libellé enregistré est traduit en option ; un ancien libellé libre
  // retombe sur « Autre (saisie libre) » (ticket 75).
  const [paymentMethodId, setPaymentMethodId] = useState(() =>
    paymentMethodOptionId(restoredDraft?.paymentMethod ?? initial.paymentMethod),
  )
  const [detailsLocked, setDetailsLocked] = useState(() =>
    isPaymentDetailsLocked(
      paymentMethodOptionId(
        restoredDraft?.paymentMethod ?? initial.paymentMethod,
      ),
    ),
  )
  const [saving, setSaving] = useState(false)


  const totals = useMemo(
    () => computeTotals(lines, discountInput, vatRateInput),
    [lines, discountInput, vatRateInput],
  )

  useEffect(() => {
    if (invoice || !date) return
    let cancelled = false
    void nextInvoiceNumber(date).then(number => {
      if (cancelled) return
      const generated = referenceFromInvoiceNumber(number)
      setAutoReference(generated)
      setReference(generated)
    }).catch(() => {
      if (!cancelled) setReference('')
    })
    return () => { cancelled = true }
  }, [invoice, date])
  /** Vrai tant que le brouillon courant n'a pas été enregistré en base. */
  const unsavedRef = useRef(false)
  // Le brouillon est lu au montage : si le composant était réutilisé pour une
  // autre facture, on n'écrit surtout pas l'état courant sous la nouvelle clé.
  const mountedKeyRef = useRef(draftKey)

  // Sérialisation à chaque modification (ticket 74). `savedAt` est calculé ici
  // pour ne pas relancer l'effet à chaque rendu.
  const draft = useMemo<InvoiceDraft>(
    () => ({
      version: DRAFT_VERSION,
      savedAt: '',
      documentType,
      clientType,
      clientId,
      walkinName,
      walkinPhone,
      walkinNif,
      date,
      dueDate,
      remindersEnabled,
      reminderOffsets,
      objectLabel,
      // Une référence encore automatique n'est pas une saisie : elle ne doit
      // pas créer de brouillon ni masquer la régénération à la visite suivante.
      reference: reference === autoReference ? '' : reference,
      lines,
      discount: discountInput,
      vatRate: vatRateInput,
      notes,
      paymentMethod,
      paymentDetails,
    }),
    [
      documentType,
      clientType,
      clientId,
      walkinName,
      walkinPhone,
      walkinNif,
      date,
      dueDate,
      remindersEnabled,
      reminderOffsets,
      objectLabel,
      reference,
      autoReference,
      lines,
      discountInput,
      vatRateInput,
      notes,
      paymentMethod,
      paymentDetails,
    ],
  )

  useEffect(() => {
    if (mountedKeyRef.current !== draftKey) return

    const payload: InvoiceDraft = { ...draft, savedAt: new Date().toISOString() }

    if (!isDraftWorthSaving(payload)) {
      // Formulaire vierge : rien à conserver, et pas de bandeau à la visite
      // suivante.
      clearInvoiceDraft(window.localStorage, draftKey)
      unsavedRef.current = false
      return
    }

    writeInvoiceDraft(window.localStorage, draftKey, payload)
    unsavedRef.current = true
  }, [draft, draftKey])

  // Avertit avant un rafraîchissement ou une fermeture tant que le brouillon
  // n'est pas enregistré. Les navigateurs imposent leur propre message.
  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (!unsavedRef.current) return
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  /** « Ignorer et repartir de zéro » : purge le brouillon et le formulaire. */
  function discardDraft() {
    clearInvoiceDraft(window.localStorage, draftKey)
    unsavedRef.current = false
    setRestoredDraft(null)
    setDocumentType(initial.documentType)
    setClientType(initial.clientType)
    setClientId(initial.clientId)
    setWalkinName(initial.walkinName)
    setWalkinPhone(initial.walkinPhone)
    setWalkinNif(initial.walkinNif)
    setDate(initial.date)
    setDueDate(initial.dueDate)
    setRemindersEnabled(invoice?.remindersEnabled ?? Boolean(initial.dueDate))
    setReminderOffsets(invoice?.reminderOffsets ?? [...reminderDays])
    setObjectLabel(initial.objectLabel)
    setReference(autoReference || initial.reference)
    setReferenceLocked(true)
    setLines(initial.lines)
    setDiscountInput(initial.discount)
    setVatRateInput(initial.vatRate)
    setNotes(initial.notes)
    setPaymentMethod(initial.paymentMethod)
    setPaymentDetails(initial.paymentDetails)
    setPaymentMethodId(paymentMethodOptionId(initial.paymentMethod))
    setDetailsLocked(isPaymentDetailsLocked(paymentMethodOptionId(initial.paymentMethod)))
  }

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
    (product) =>
      product.id
        ? [
            {
              id: product.id,
              label: product.name,
              hint: formatAmount(product.unitPrice),
            },
          ]
        : [],
  )

  /**
   * Changer de moyen de paiement préremplit le numéro et verrouille le champ
   * quand l'option le fournit (ticket 75).
   */
  function handlePaymentMethodChange(id: string) {
    const option = paymentMethodOption(id)
    setPaymentMethodId(id)
    if (!option) return

    // Saisie libre : le libellé redevient un champ texte (on garde le texte
    // courant pour ne pas laisser la facture sans moyen de paiement), le
    // numéro aussi.
    if (id !== CUSTOM_PAYMENT_METHOD_ID) setPaymentMethod(option.label)
    setPaymentDetails(option.details)
    setDetailsLocked(isPaymentDetailsLocked(id))
  }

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
    if (saving) return
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const keepStatus = submitter instanceof HTMLButtonElement && submitter.value === 'keep-status'
    const finishDraft = invoice?.status === 'draft' &&
      submitter instanceof HTMLButtonElement && submitter.value === 'finish-draft'
    const immediate = canApproveImmediately && approveImmediately && !keepStatus && !finishDraft
    const finish = finishDraft || (canFinish && !keepStatus && !canApproveImmediately && (admin || !!invoice))

    if (dueDate && remindersEnabled && reminderOffsets.length === 0) {
      showToast({ type: 'error', message: 'Sélectionnez au moins un délai ou désactivez les rappels.' })
      return
    }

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
      showToast({ type: 'error', message: 'Sélectionnez un client.' })
      return
    }

    if (clientType === 'walkin' && !walkinName.trim()) {
      showToast({
        type: 'error',
        message: 'Renseignez le nom du client de circonstance.',
      })
      return
    }

    if (!objectLabel.trim()) {
      showToast({ type: 'error', message: 'Renseignez l’objet de la facture.' })
      return
    }

    if (lines.length === 0) {
      showToast({ type: 'error', message: 'Ajoutez au moins une ligne.' })
      return
    }

    // La quantité doit être positive ; la désignation est vérifiée juste
    // après (ticket 85 : plus aucune ligne sans description).
    const invalidQuantity = lines.findIndex(
      (line) => !(toNumber(line.quantity) > 0),
    )
    if (invalidQuantity >= 0) {
      showToast({
        type: 'error',
        message: `Ligne ${invalidQuantity + 1} : la quantité doit être supérieure à 0.`,
      })
      return
    }

    // Sans désignation, le PDF imprimerait « — » : une ligne sans texte est
    // refusée (ticket 85), comme une ligne ajoutée par erreur.
    const missingDesignation = lines.findIndex(
      (line) => !line.description.trim(),
    )
    if (missingDesignation >= 0) {
      showToast({
        type: 'error',
        message: `Ligne ${missingDesignation + 1} : renseignez une désignation.`,
      })
      return
    }

    setSaving(true)
    try {
      const now = new Date().toISOString()
      const approval = immediate ? {
        status: 'approved' as const,
        approvedAt: now,
        approvedBy: userProfile?.id,
        approvalRequestedAt: undefined,
        approvalRequestedBy: undefined,
        rejectionReason: undefined,
      } : undefined
      if (approval) {
        const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
        if (error || data?.currentLevel !== 'aal2' || !approval.approvedBy) {
          throw new Error('Vérifiez votre second facteur dans Sécurité ou décochez l’approbation immédiate.')
        }
      }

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
        ...reminderSettings(dueDate, remindersEnabled, reminderOffsets),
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
          status: approval?.status ?? (finish ? 'ready' : invoice.status),
        }
        if (approval) {
          await stageInvoiceTransition(invoice, { ...common, ...approval })
        } else if (finish) {
          await stageInvoiceTransition(invoice, {
            ...common,
            status: 'ready',
            approvalRequestedAt: undefined,
            approvalRequestedBy: undefined,
            approvedAt: undefined,
            approvedBy: undefined,
            rejectionReason: undefined,
          })
        } else {
          const invoiceId = invoice.id
          await db.transaction('rw', db.invoices, async () => {
            const current = await db.invoices.get(invoiceId)
            if (!current || current.deletedAt || !canEditInvoice(current, role) ||
                current.status !== invoice.status || current.updatedAt !== invoice.updatedAt) {
              throw new Error('La facture a changé. Rouvrez sa fiche avant de la modifier.')
            }
            await db.invoices.update(invoiceId, common)
          })
        }
        // Enregistré : le brouillon local n'a plus de raison d'être.
        clearInvoiceDraft(window.localStorage, draftKey)
        unsavedRef.current = false
        const changes = diffInvoice(invoice, updated)
        if (Object.keys(changes).length > 0) {
          await logInvoiceAction(invoice.id, 'updated', changes)
        }
        showToast({ type: 'success', message: finish ? 'Document prêt à imprimer.' : 'Modifications enregistrées sur cet appareil.' })
        navigate(`/invoices/${invoice.id}`)
      } else {
        const created = await db.transaction('rw', db.invoices, async () => {
          const number = await nextInvoiceNumber(date)
          const document: Invoice = {
            ...common,
            id: uuid(),
            number,
            reference: referenceFromInvoiceNumber(number),
            status: finish ? 'ready' : 'draft',
            ...approval,
            createdAt: now,
          }
          await db.invoices.add(document)
          return document
        })
        clearInvoiceDraft(window.localStorage, draftKey)
        unsavedRef.current = false
        if (created.id) await logInvoiceAction(created.id, 'created')
        showToast({ type: 'success', message: finish ? 'Document prêt à imprimer.' : 'Brouillon enregistré sur cet appareil.' })
        navigate(finish || immediate ? `/invoices/${created.id}` : '/invoices')
      }
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setSaving(false)
    }
  }

  if (!allowed) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-brand-red">Action non autorisée.</p>
        <p className="text-sm text-gray-500">
          {invoice?.status === 'pending_approval'
            ? 'Cette facture est en attente d’approbation. Son contenu est verrouillé jusqu’à la décision.'
            : 'Seul un administrateur peut corriger cette facture.'}
        </p>
        <button
          type="button"
          onClick={() =>
            navigate(invoice?.id ? `/invoices/${invoice.id}` : '/invoices')
          }
          className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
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

      <form onSubmit={handleSubmit} onInvalidCapture={event => {
        const field = event.target
        if (!(field instanceof HTMLInputElement) || field !== event.currentTarget.querySelector(':invalid')) return
        const label = field.labels?.[0]?.textContent?.trim()
        showToast({ type: 'error', message: [label, field.validationMessage].filter(Boolean).join(' — ') })
      }} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageTitle icon={TitleIcon}>
          {invoice ? `Modifier la facture ${invoice.number}` : 'Nouvelle facture'}
        </PageTitle>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() =>
              navigate(invoice?.id ? `/invoices/${invoice.id}` : '/invoices')
            }
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? 'Enregistrement…' : canApproveImmediately && approveImmediately ? 'Enregistrer et approuver' : 'Enregistrer'}
          </button>
          {canFinish && (
            <button
              type="submit"
              value="keep-status"
              disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray disabled:opacity-60"
            >
              {invoice?.status === 'rejected' ? 'Enregistrer les corrections' : 'Enregistrer comme brouillon'}
            </button>
          )}
          {canApproveImmediately && invoice?.status === 'draft' && (
            <button type="submit" value="finish-draft" disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray disabled:opacity-60">
              Enregistrer et préparer pour envoi
            </button>
          )}
        </div>
      </div>
      {canApproveImmediately && (
        <label className="ui-card flex items-center gap-3 p-4 text-sm font-semibold">
          <input type="checkbox" checked={approveImmediately} onChange={event => setApproveImmediately(event.target.checked)} />
          Approuver immédiatement ce document
        </label>
      )}

      {restoredDraft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-brand-black">
          <span>Un brouillon non enregistré a été restauré.</span>
          <button
            type="button"
            onClick={discardDraft}
            className="font-semibold text-brand-red hover:underline"
          >
            Ignorer et repartir de zéro
          </button>
        </div>
      )}

      <section className="ui-card p-4">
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
              onChange={(event) => {
                const next = event.target.value
                if (!dueDate || !next) setRemindersEnabled(Boolean(next))
                setDueDate(next)
              }}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-gray-500">
              {dueDate ? `Sur le document : ${formatShortDate(dueDate)}` : '—'}
            </p>
            {dueDate && <fieldset className="mt-3 space-y-2 text-sm">
              <legend className="sr-only">Rappels</legend>
              <label><input type="checkbox" checked={remindersEnabled} onChange={e => setRemindersEnabled(e.target.checked)} /> M'envoyer un rappel avant/après l'échéance</label>
              {remindersEnabled && <>
                <div className="flex gap-3">{reminderDays.map(day => <label key={day}>
                  <input type="checkbox" checked={reminderOffsets.includes(day)} onChange={e => {
                    const checked = e.target.checked
                    setReminderOffsets(days => checked ? [...days, day] : days.filter(d => d !== day))
                  }} /> {reminderLabel(day)}
                </label>)}</div>
                <p className="text-xs text-gray-500">Vous recevrez une notification dans l'application et sur votre navigateur à ces dates.</p>
              </>}
            </fieldset>}
          </div>
          <div className="w-full min-w-0 sm:min-w-56 sm:flex-1">
            <label
              htmlFor="invoice-reference"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Réf.
            </label>
            <div className="flex items-center gap-2">
              <input
                id="invoice-reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                readOnly={!invoice || referenceLocked}
                placeholder="N°73/D-GCFI/26"
                className={`${inputClass} w-full ${
                  !invoice || referenceLocked ? 'bg-brand-gray text-gray-600' : ''
                }`}
              />
              {invoice && referenceLocked && (
                <button
                  type="button"
                  onClick={() => setReferenceLocked(false)}
                  title="Modifier la référence"
                  aria-label="Modifier la référence"
                  className="rounded border border-gray-300 p-1.5 text-brand-black hover:bg-brand-gray"
                >
                  <Pencil size={14} />
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {!invoice ? 'Le compteur est celui du numéro de facture.' : referenceLocked
                ? 'Générée automatiquement. Cliquez sur « Modifier » pour la changer.'
                : 'Saisie libre : la référence ne sera plus régénérée.'}
            </p>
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

      <section className="ui-card p-4">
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
            <div className="w-full min-w-0 sm:flex-1">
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
            <div className="w-full min-w-0 sm:flex-1">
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

      <section className="ui-card p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-black">
            Lignes
          </h2>
          <button
            type="button"
            onClick={() => setLines((previous) => [...previous, newLine()])}
            className="rounded-lg border border-gray-300 px-3 py-1 text-sm font-medium text-brand-black hover:bg-brand-gray"
          >
            Ajouter une ligne
          </button>
        </div>

        {/* Pas d'overflow ici : les listes d'autocomplétion seraient rognées. */}
        <div>
          <table className="block w-full text-left text-sm xl:table xl:table-fixed">
            <thead className="ui-table-head hidden xl:table-header-group">
              <tr>
                <th className="px-2 py-2 font-semibold">Désignation</th>
                <th className="w-20 px-2 py-2 font-semibold">Qté</th>
                <th className="w-28 px-2 py-2 font-semibold">Prix unitaire</th>
                <th className="w-32 px-2 py-2 font-semibold">Total</th>
                <th className="w-28 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="block space-y-3 xl:table-row-group xl:space-y-0">
              {totals.computedLines.map((line) => (
                <tr key={line.key} className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 p-3 align-top xl:table-row xl:rounded-none xl:border-0 xl:p-0">
                  <td className="col-span-2 block min-w-0 xl:table-cell xl:p-2">
                    <span className="mb-1 block text-xs font-semibold text-stone-600 xl:hidden">Désignation</span>
                    <DesignationAutocomplete
                      options={productOptions}
                      value={line.description}
                      onChange={(text) =>
                        // Texte libre : la ligne cesse d'être liée au produit,
                        // mais garde son prix déjà saisi.
                        updateLine(line.key, { description: text, productId: '' })
                      }
                      onSelect={(productId) =>
                        handleProductSelect(line.key, productId)
                      }
                      placeholder="Produit ou texte libre…"
                    />
                  </td>
                  <td className="block min-w-0 xl:table-cell xl:p-2">
                    <label htmlFor={`line-quantity-${line.key}`} className="mb-1 block text-xs font-semibold text-stone-600 xl:sr-only">Qté</label>
                    <input
                      id={`line-quantity-${line.key}`}
                      type="number"
                      min="0"
                      step="any"
                      value={line.quantity}
                      onChange={(event) =>
                        updateLine(line.key, { quantity: event.target.value })
                      }
                      className={`${inputClass} w-full min-w-0`}
                    />
                  </td>
                  <td className="block min-w-0 xl:table-cell xl:p-2">
                    <label htmlFor={`line-price-${line.key}`} className="mb-1 block text-xs font-semibold text-stone-600 xl:sr-only">Prix unitaire</label>
                    <input
                      id={`line-price-${line.key}`}
                      type="number"
                      min="0"
                      step="any"
                      value={line.unitPrice}
                      onChange={(event) =>
                        updateLine(line.key, { unitPrice: event.target.value })
                      }
                      className={`${inputClass} w-full min-w-0`}
                    />
                  </td>
                  <td className="block min-w-0 break-words text-brand-black xl:table-cell xl:p-2">
                    <span className="mb-1 block text-xs font-semibold text-stone-600 xl:hidden">Total</span>
                    {formatAmount(line.total)}
                  </td>
                  <td className="block min-w-0 self-end text-right xl:table-cell xl:p-2">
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
        <section className="space-y-4 ui-card p-4">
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
              <div className="min-w-0 flex-1 basis-48">
                <label
                  htmlFor="invoice-payment-method"
                  className="mb-1 block text-sm font-medium text-brand-black"
                >
                  Moyen de paiement
                </label>
                <select
                  id="invoice-payment-method"
                  value={paymentMethodId}
                  onChange={(event) =>
                    handlePaymentMethodChange(event.target.value)
                  }
                  className={`${inputClass} w-full`}
                >
                  {paymentMethodOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-gray-500">
                  Le numéro est prérempli automatiquement. Cliquez sur
                  « Modifier » pour le changer au cas par cas.
                </p>
              </div>

              {paymentMethodId === CUSTOM_PAYMENT_METHOD_ID && (
                <div className="min-w-0 flex-1 basis-48">
                  <label
                    htmlFor="invoice-payment-label"
                    className="mb-1 block text-sm font-medium text-brand-black"
                  >
                    Libellé
                  </label>
                  <input
                    id="invoice-payment-label"
                    value={paymentMethod}
                    onChange={(event) => setPaymentMethod(event.target.value)}
                    placeholder="Par Western Union"
                    className={`${inputClass} w-full`}
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="invoice-payment-details"
                  className="mb-1 block text-sm font-medium text-brand-black"
                >
                  Détails
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="invoice-payment-details"
                    value={paymentDetails}
                    onChange={(event) => setPaymentDetails(event.target.value)}
                    readOnly={detailsLocked}
                    placeholder={detailsLocked ? '' : 'Numéro ou mention'}
                    className={`${inputClass} ${
                      detailsLocked ? 'bg-brand-gray text-gray-600' : ''
                    }`}
                  />
                  {detailsLocked && (
                    <button
                      type="button"
                      onClick={() => setDetailsLocked(false)}
                      title="Modifier le numéro"
                      aria-label="Modifier le numéro"
                      className="rounded border border-gray-300 p-1.5 text-brand-black hover:bg-brand-gray"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="ui-card p-4">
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
