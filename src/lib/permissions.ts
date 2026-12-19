import type { Invoice } from '../db/db'
import type { UserRole } from './roles'

type Role = UserRole | null | undefined
type InvoiceStatus = Pick<Invoice, 'status'>

export function isLockedInvoice(invoice: InvoiceStatus): boolean {
  return ['approved', 'sent', 'partial', 'paid', 'converted', 'cancelled'].includes(invoice.status)
}

export function canDuplicateInvoice(invoice: InvoiceStatus): boolean {
  return !isLockedInvoice(invoice) || invoice.status === 'cancelled' || invoice.status === 'paid'
}

export function canCancelInvoice(invoice: InvoiceStatus, role: Role): boolean {
  return (isAdmin(role) || role === 'secretary') &&
    (['approved', 'sent', 'partial'].includes(invoice.status) ||
      (invoice.status === 'converted' && isAdmin(role)))
}

function isAdmin(role: Role): boolean {
  return role === 'admin' || role === 'superadmin'
}

/** La création reste ouverte à tous les rôles métier. */
export function canCreateInvoice(): boolean {
  return true
}

/** Le contenu est figé pendant l’approbation. Une secrétaire ne modifie que les brouillons. */
export function canEditInvoice(invoice: InvoiceStatus, role: Role): boolean {
  if (invoice.status === 'pending_approval' || isLockedInvoice(invoice)) return false
  if (isAdmin(role)) return true
  return role === 'secretary' && invoice.status === 'draft'
}

/** Seuls les administrateurs peuvent supprimer définitivement une facture. */
export function canDeleteInvoice(role: Role): boolean {
  return isAdmin(role)
}

/** La secrétaire ne fait évoluer que les brouillons ; une facture envoyée est verrouillée. */
export function canChangeStatus(invoice: InvoiceStatus, role: Role): boolean {
  if (isLockedInvoice(invoice) || invoice.status === 'pending_approval') return false
  if (isAdmin(role)) return true
  return role === 'secretary' && invoice.status === 'draft'
}

/**
 * La soumission pour envoi se fait depuis un document terminé.
 */
export function canSubmitForApproval(invoice: InvoiceStatus, role: Role): boolean {
  if (invoice.status !== 'ready') return false
  return isAdmin(role) || role === 'secretary'
}

/** La page des demandes d'approbation est réservée aux administrateurs. */
export function canViewApprovals(role: Role): boolean {
  return isAdmin(role)
}

/**
 * Approuver ou rejeter est une décision d'administrateur, et seulement tant
 * que la facture attend une décision (même règle que la RLS
 * `invoices_update_by_role` côté Supabase).
 */
export function canDecideApproval(invoice: InvoiceStatus, role: Role): boolean {
  return isAdmin(role) && invoice.status === 'pending_approval'
}

/** La conversion d'une proforma est réservée aux administrateurs. */
export function canConvertProforma(role: Role): boolean {
  return isAdmin(role)
}

/** Le journal d'activité est réservé aux administrateurs. */
export function canViewActivityLog(role: Role): boolean {
  return isAdmin(role)
}

/** L'export et l'import des données sont réservés aux administrateurs. */
export function canExportData(role: Role): boolean {
  return isAdmin(role)
}

/** Le PDF signé est réservé aux administrateurs actifs. */
export function canDownloadSignedPdf(role: Role): boolean {
  return isAdmin(role)
}

/** Envoi ou renvoi par un administrateur actif. */
export function canSendInvoice(invoice: InvoiceStatus, role: Role): boolean {
  if (!isAdmin(role)) return false
  return invoice.status === 'approved' || invoice.status === 'sent' || invoice.status === 'paid'
}

/**
 * Créer un client malgré un doublon détecté (ticket 76) : la dérogation est
 * réservée aux administrateurs, la secrétaire reste bloquée.
 */
export function canForceClientCreation(role: Role): boolean {
  return isAdmin(role)
}

/** La fusion de fiches clients est réservée aux administrateurs (ticket 76). */
export function canMergeClients(role: Role): boolean {
  return isAdmin(role)
}

/** La gestion des comptes est réservée au superadmin. */
export function canManageUsers(role: Role): boolean {
  return role === 'superadmin'
}

/** La réinitialisation de la base est réservée au superadmin. */
export function canResetDatabase(role: Role): boolean {
  return role === 'superadmin'
}

export function canAccessUsers(role: Role): boolean {
  return isAdmin(role)
}
