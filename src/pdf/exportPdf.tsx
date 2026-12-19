import { db } from '../db/db'
import type { Invoice } from '../db/db'
import { pdfFileName } from '../lib/document'
import { needsSignedPdf } from '../lib/invoiceStatus'
import { supabase } from '../lib/supabase'
import { syncPending } from '../lib/sync'

type SignedPdfAttempt = {
  pdfBase64?: string
  error: unknown
}

async function requestSignedPdf(invoiceId: string): Promise<SignedPdfAttempt> {
  const { data, error } = await supabase.functions.invoke('generate-signed-pdf', {
    body: { invoiceId },
  })
  return {
    pdfBase64:
      typeof data?.pdfBase64 === 'string' && data.pdfBase64
        ? data.pdfBase64
        : undefined,
    error,
  }
}

/**
 * La signature est produite côté serveur à partir de la ligne Supabase : une
 * facture encore locale, ou dont la dernière modification n'est pas poussée,
 * donne « facture introuvable » (404) ou « statut incompatible » (409). On
 * pousse donc l'attente avant de demander le PDF.
 */
async function ensureInvoiceSynced(invoice: Invoice): Promise<void> {
  if (invoice.syncStatus === 'synced') return

  const outcome = await syncPending()
  const fresh = invoice.id ? await db.invoices.get(invoice.id) : undefined
  if (fresh?.syncStatus === 'synced') return
  if (!outcome.ok) {
    throw new Error(
      outcome.message ??
        'Synchronisation impossible : le PDF signé ne peut pas être généré.',
    )
  }

  throw new Error('Le document n’est pas encore synchronisé. Vérifiez la connexion puis réessayez.')
}

/** 404 et 409 viennent d'un décalage local/serveur : une nouvelle poussée peut le corriger. */
function isSyncRelated(error: unknown): boolean {
  const status = (error as { context?: Response } | null)?.context?.status
  return status === 404 || status === 409
}

/**
 * Message lisible pour l'utilisateur. Le corps JSON de l'Edge Function
 * (`{ error: "…" }`) est préféré au message générique du client Supabase.
 */
async function signedPdfFailure(error: unknown): Promise<string> {
  const context = (error as { context?: Response } | null)?.context
  const raw = (error as { message?: string } | null)?.message ?? ''

  const candidates: string[] = []
  if (context && !context.bodyUsed) {
    try {
      candidates.push(await context.clone().text())
    } catch {
      // Corps déjà consommé par le client Supabase : on garde `message`.
    }
  }
  if (raw) candidates.push(raw)

  let serverMessage = ''
  for (const text of candidates) {
    try {
      const parsed = JSON.parse(text) as { error?: unknown }
      if (typeof parsed?.error === 'string' && parsed.error) {
        serverMessage = parsed.error
        break
      }
    } catch {
      // Réponse non JSON (proxy, coupure réseau).
    }
  }

  if (!context) {
    return 'Serveur injoignable : le PDF signé n’a pas pu être généré. Vérifiez la connexion.'
  }

  switch (context.status) {
    case 401:
      return 'Session expirée : reconnectez-vous pour télécharger le PDF signé.'
    case 403:
      return serverMessage || 'Le PDF signé est réservé au personnel connecté autorisé.'
    case 404:
      return 'Facture introuvable sur le serveur : synchronisez la facture puis réessayez.'
    case 409:
      return 'Le statut de la facture sur le serveur ne permet pas la signature : synchronisez puis réessayez.'
    case 503:
      return serverMessage || 'Signature ou cachet indisponible sur le serveur.'
    default:
      return (
        serverMessage ||
        `Génération du PDF signé impossible (erreur ${context.status}).`
      )
  }
}

export async function invoicePdfBlob(invoice: Invoice): Promise<Blob> {
  if (!needsSignedPdf(invoice.status)) {
    const { localPdf } = await import('./localPdf')
    return localPdf(invoice)
  }

  if (!invoice.id) {
    throw new Error('Facture sans identifiant : le PDF signé est impossible.')
  }

  await ensureInvoiceSynced(invoice)

  let attempt = await requestSignedPdf(invoice.id)

  // Décalage local/serveur : on force une nouvelle poussée puis un seul essai.
  if (attempt.error && isSyncRelated(attempt.error)) {
    await db.invoices.update(invoice.id, { syncStatus: 'pending' })
    await syncPending()
    const fresh = await db.invoices.get(invoice.id)
    if (fresh?.syncStatus === 'synced') attempt = await requestSignedPdf(invoice.id)
  }

  if (attempt.error) throw new Error(await signedPdfFailure(attempt.error))
  if (!attempt.pdfBase64) {
    throw new Error('Le serveur n’a pas renvoyé de PDF signé.')
  }

  const bytes = Uint8Array.from(atob(attempt.pdfBase64), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: 'application/pdf' })
}

export async function downloadInvoicePdf(invoice: Invoice): Promise<void> {
  const blob = await invoicePdfBlob(invoice)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = pdfFileName(invoice.number)
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function selectedPdfBlob(invoices: Invoice[]): Promise<Blob> {
  if (invoices.length === 1) return invoicePdfBlob(invoices[0])

  const { PDFDocument } = await import('pdf-lib')
  const merged = await PDFDocument.create()
  for (const invoice of invoices) {
    const blob = await invoicePdfBlob(invoice)
    const source = await PDFDocument.load(await blob.arrayBuffer())
    const pages = await merged.copyPages(source, source.getPageIndices())
    for (const page of pages) merged.addPage(page)
  }
  return new Blob([Uint8Array.from(await merged.save())], { type: 'application/pdf' })
}
