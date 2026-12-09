import type { Invoice } from '../db/db'
import type { UserRole } from './roles'

type Role = UserRole | null | undefined
type InvoiceStatus = Pick<Invoice, 'status'>

function isAdmin(role: Role): boolean {
  return role === 'admin' || role === 'superadmin'
}

/** La création reste ouverte à tous les rôles métier. */
export function canCreateInvoice(): boolean {
  return true
}

/** Une secrétaire ne modifie que les brouillons. */
export function canEditInvoice(invoice: InvoiceStatus, role: Role): boolean {
  if (isAdmin(role)) return true
  return role === 'secretary' && invoice.status === 'draft'
}

/** Seuls les administrateurs peuvent supprimer définitivement une facture. */
export function canDeleteInvoice(role: Role): boolean {
  return isAdmin(role)
}

/** La secrétaire peut faire évoluer un brouillon ou une facture envoyée. */
export function canChangeStatus(invoice: InvoiceStatus, role: Role): boolean {
  if (isAdmin(role)) return true
  return (
    role === 'secretary' &&
    (invoice.status === 'draft' || invoice.status === 'sent')
  )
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

/** La gestion des comptes est réservée au superadmin. */
export function canManageUsers(role: Role): boolean {
  return role === 'superadmin'
}

/** La réinitialisation de la base est réservée au superadmin. */
export function canResetDatabase(role: Role): boolean {
  return role === 'superadmin'
}
