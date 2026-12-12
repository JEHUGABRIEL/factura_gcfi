import { requireAdmin } from '../_shared/auth.ts'
import { HttpError, errorResponse, json, preflight } from '../_shared/http.ts'
import { markInvoiceSent } from '../_shared/mark-sent.ts'
import type { SentChannel } from '../_shared/mark-sent.ts'

const CHANNELS: readonly SentChannel[] = ['download', 'whatsapp']

type InvoiceRow = {
  id: string
  status: string
}

/**
 * Enregistre un envoi effectué hors email (téléchargement, WhatsApp). L’écriture utilise le JWT
 * de l’administrateur pour appliquer la RLS et identifier l’auteur.
 */
export async function handleRequest(req: Request) {
  if (req.method === 'OPTIONS') return preflight()

  try {
    if (req.method !== 'POST') {
      throw new HttpError(405, 'Méthode non autorisée.')
    }

    const { admin, caller, user } = await requireAdmin(req)
    const body = await req.json().catch(() => null)

    if (!body || typeof body.invoiceId !== 'string' || !body.invoiceId.trim()) {
      throw new HttpError(400, 'Identifiant de facture requis.')
    }
    if (!CHANNELS.includes(body.channel)) {
      throw new HttpError(400, 'Canal d’envoi inconnu.')
    }
    const channel = body.channel as SentChannel

    const { data, error } = await admin
      .from('invoices')
      .select('id, status')
      .eq('id', body.invoiceId)
      .is('deleted_at', null)
      .maybeSingle()

    if (error) throw new HttpError(500, 'Lecture de la facture impossible.')
    if (!data) throw new HttpError(404, 'Facture introuvable.')

    const invoice = data as InvoiceRow
    if (invoice.status !== 'approved' && invoice.status !== 'sent') {
      throw new HttpError(
        403,
        'Seule une facture approuvée ou déjà envoyée peut être marquée envoyée.',
      )
    }

    const stamp = await markInvoiceSent(caller, invoice.id, channel, user.id)

    return json({ ok: true, ...stamp })
  } catch (error) {
    return errorResponse(error)
  }
}
