import { Mail, MessageCircle, Share2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { sendInvoiceEmail } from '../lib/invoiceEmail'
import { applyInvoiceSentLocally, recordInvoiceSent } from '../lib/invoiceSending'
import { canEditInvoice, canSendInvoice, canSubmitForApproval } from '../lib/permissions'
import type { UserRole } from '../lib/roles'
import { showToast } from '../lib/toast'
import { isValidEmail } from '../lib/userProfiles'
import { whatsappNumber, whatsappUrl } from '../lib/whatsapp'
import { pdfFileName } from '../lib/document'
import { downloadInvoicePdf, invoicePdfBlob } from '../pdf/exportPdf'

type Channel = 'whatsapp' | 'email'

const buttonClass = 'rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50'

export default function InvoiceShareDialog({ invoice, role, onClose, onDownload }: {
  invoice: Invoice
  role: UserRole | null
  onClose: () => void
  onDownload?: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [editing, setEditing] = useState<Channel | null>(null)
  const [contact, setContact] = useState('')
  const [temporary, setTemporary] = useState<Partial<Record<Channel, string>>>({})
  const [busy, setBusy] = useState(false)
  const [prepared, setPrepared] = useState(false)
  const [nativePdf, setNativePdf] = useState<{ invoice: Invoice; file: File | null }>()
  const [error, setError] = useState<string | null>(null)
  const id = invoice.id
  const maySend = Boolean(id) && canSendInvoice(invoice, role)
  const clientId = invoice.clientType === 'walkin' ? undefined : invoice.clientId ?? invoice.clientSnapshot.id
  const client = useLiveQuery(async () => {
    const row = clientId ? await db.clients.get(clientId) : undefined
    return row && !row.deletedAt ? row : null
  }, [clientId])
  const contacts = client ?? (clientId ? null : invoice.clientSnapshot)
  const email = temporary.email ?? contacts?.email
  const whatsapp = temporary.whatsapp ?? contacts?.whatsappPhone
  const whatsappLink = whatsappUrl(whatsapp)
  const canTryNativeShare = maySend && Boolean(whatsappLink) &&
    typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
  const nativeFile = nativePdf?.invoice === invoice ? nativePdf.file : undefined
  const readyToSubmit = canSubmitForApproval(invoice, role)
  const editBeforeSubmit = (invoice.status === 'draft' || invoice.status === 'rejected') && canEditInvoice(invoice, role)

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  useEffect(() => {
    if (!canTryNativeShare) return
    let active = true
    // Le clic doit ouvrir immédiatement le menu de partage de l’appareil.
    void invoicePdfBlob(invoice).then(blob => {
      const file = new File([blob], pdfFileName(invoice.number), { type: 'application/pdf' })
      if (active) setNativePdf({ invoice, file: navigator.canShare({ files: [file] }) ? file : null })
    }).catch(() => {
      if (active) setNativePdf({ invoice, file: null })
    })
    return () => { active = false }
  }, [canTryNativeShare, invoice])

  function changeContact(channel: Channel) {
    setContact((channel === 'whatsapp' ? whatsapp : email) ?? '')
    setEditing(channel)
    setError(null)
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || !maySend || busy) return
    const value = contact.trim()
    if (editing === 'whatsapp' ? !whatsappNumber(value) : !isValidEmail(value)) {
      setError(editing === 'whatsapp' ? 'Saisissez un numéro WhatsApp valide.' : 'Saisissez une adresse email valide.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const activeClientId = client?.id
      if (activeClientId) {
        await db.transaction('rw', db.clients, async () => {
          const latest = await db.clients.get(activeClientId)
          if (!latest || latest.deletedAt) throw new Error('La fiche client n’est plus disponible.')
          const patch = editing === 'whatsapp' ? { whatsappPhone: value } : { email: value }
          await db.clients.update(latest, { ...patch, syncStatus: 'pending' })
        })
      } else {
        setTemporary(current => ({ ...current, [editing]: value }))
      }
      setEditing(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Enregistrement de la coordonnée impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function prepareWhatsApp(downloadOnly = false) {
    if (!maySend || !whatsappLink || busy) return
    setError(null)
    if (nativeFile && !downloadOnly) {
      setBusy(true)
      try {
        await navigator.share({ files: [nativeFile] })
        setPrepared(true)
      } catch (reason) {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
          setNativePdf({ invoice, file: null })
          setError('Le partage de fichier est indisponible. Téléchargez le PDF pour le joindre dans WhatsApp.')
        }
      } finally {
        setBusy(false)
      }
      return
    }
    const tab = window.open('', '_blank')
    if (!tab) {
      setError('Autorisez les fenêtres contextuelles pour ouvrir WhatsApp.')
      return
    }
    tab.opener = null
    setBusy(true)
    try {
      await downloadInvoicePdf(invoice)
      tab.location.href = whatsappLink
      setPrepared(true)
    } catch (reason) {
      tab.close()
      setError(reason instanceof Error ? reason.message : 'Préparation du PDF impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function finishSharing(channel: Channel) {
    if (!id || !maySend || busy || (channel === 'whatsapp' && !prepared)) return
    if (channel === 'email' && !isValidEmail(email ?? '')) return
    setError(null)
    setBusy(true)
    try {
      const stamp = channel === 'email'
        ? await sendInvoiceEmail(id, email ?? '')
        : await recordInvoiceSent(id, 'whatsapp')
      await applyInvoiceSentLocally(invoice, stamp)
      showToast({ type: 'success', message: channel === 'email' ? 'Document envoyé par email.' : 'Envoi WhatsApp enregistré.' })
      onClose()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Envoi impossible.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl bg-transparent p-0 backdrop:bg-black/50">
      <div className="ui-modal space-y-4">
        <header className="flex items-start gap-3">
          <Share2 aria-hidden="true" className="mt-1 h-5 w-5 shrink-0 text-[#234536]" />
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-bold">Partager au client</h2>
            <p className="mt-1 break-words text-sm text-stone-600">{invoice.number} · {invoice.clientSnapshot.name}</p>
          </div>
          <button type="button" aria-label="Fermer" title="Fermer" onClick={onClose} disabled={busy} className="rounded-lg p-2 hover:bg-stone-100 disabled:opacity-50">
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        {!maySend ? (
          <div className="space-y-3 text-sm text-stone-700">
            {invoice.status === 'pending_approval' ? <p>Le document est en cours d’approbation pour signature.</p>
              : invoice.status === 'approved' || invoice.status === 'sent' || invoice.status === 'paid' ? <p>Un administrateur doit partager le document signé.</p>
                : invoice.status === 'partial' || invoice.status === 'cancelled' || invoice.status === 'converted'
                  ? <p>Le partage est disponible pour les documents approuvés, envoyés ou payés.</p>
                  : invoice.status === 'ready'
                    ? <p>Soumettez le document à l’approbation pour signature avant l’envoi.</p>
                    : <p>Terminez le document, puis soumettez-le à l’approbation pour signature avant l’envoi.</p>}
            {(readyToSubmit || editBeforeSubmit) && (
              <Link to={`/invoices/${id}${editBeforeSubmit ? '/edit' : ''}`} onClick={onClose} className="inline-block font-semibold text-[#234536] underline underline-offset-4">
                {editBeforeSubmit ? 'Ouvrir le formulaire du document' : 'Ouvrir la fiche pour soumettre le document'}
              </Link>
            )}
          </div>
        ) : client === undefined ? <p className="text-sm text-stone-600">Chargement des coordonnées…</p>
          : editing ? (
            <form onSubmit={saveContact} className="space-y-3">
              <label htmlFor={`${titleId}-contact`} className="block text-sm font-semibold">
                {editing === 'whatsapp' ? 'Numéro WhatsApp' : 'Adresse email'}
              </label>
              {!client && <p className="text-sm text-stone-600">Cette coordonnée servira à cet envoi.</p>}
              <input id={`${titleId}-contact`} type={editing === 'whatsapp' ? 'tel' : 'email'} required value={contact}
                onChange={event => setContact(event.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={buttonClass} disabled={busy}>Enregistrer</button>
                <button type="button" className={buttonClass} onClick={() => { setEditing(null); setError(null) }} disabled={busy}>Retour</button>
              </div>
            </form>
          ) : (
            <>
              <section aria-label="Partage WhatsApp" className="space-y-2 rounded-xl border border-stone-200 p-3 text-sm">
                <h3 className="flex items-center gap-2 font-semibold"><MessageCircle aria-hidden="true" size={17} /> WhatsApp</h3>
                {whatsappLink ? (
                  <>
                    <p className="text-stone-600">Destinataire : {whatsapp}</p>
                    <p className="text-stone-600">Utilisez le compte WhatsApp GCFI (+236 72 72 72 08) pour envoyer le PDF.</p>
                    {nativeFile && <p className="text-stone-600">Choisissez WhatsApp, puis le destinataire.</p>}
                    {(!canTryNativeShare || nativeFile === null) && <p className="text-stone-600">Joignez le PDF téléchargé dans la conversation.</p>}
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={buttonClass} onClick={() => void prepareWhatsApp()}
                        disabled={busy || (canTryNativeShare && nativeFile === undefined)}>
                        {nativeFile ? 'Partager le PDF' : canTryNativeShare && nativeFile === undefined ? 'Chargement du PDF…' : 'Télécharger et ouvrir WhatsApp'}
                      </button>
                      {nativeFile && <button type="button" className={buttonClass} onClick={() => void prepareWhatsApp(true)} disabled={busy}>
                        Télécharger et ouvrir WhatsApp
                      </button>}
                      {prepared && <button type="button" className={buttonClass} onClick={() => void finishSharing('whatsapp')} disabled={busy}>Confirmer l’envoi</button>}
                    </div>
                  </>
                ) : <button type="button" className={buttonClass} onClick={() => changeContact('whatsapp')} disabled={busy}>Ajouter le numéro WhatsApp</button>}
              </section>
              <section aria-label="Partage par email" className="space-y-2 rounded-xl border border-stone-200 p-3 text-sm">
                <h3 className="flex items-center gap-2 font-semibold"><Mail aria-hidden="true" size={17} /> Email</h3>
                {email && isValidEmail(email) ? (
                  <>
                    <p className="break-all text-stone-600">{email}</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={buttonClass} onClick={() => void finishSharing('email')} disabled={busy}>Confirmer l’envoi par email</button>
                      <button type="button" className={buttonClass} onClick={() => changeContact('email')} disabled={busy}>Modifier l’adresse</button>
                    </div>
                  </>
                ) : <button type="button" className={buttonClass} onClick={() => changeContact('email')} disabled={busy}>Ajouter l’adresse email</button>}
              </section>
              {onDownload && <button type="button" className={buttonClass} onClick={onDownload} disabled={busy}>Télécharger le PDF</button>}
            </>
          )}
        {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}
      </div>
    </dialog>
  )
}
