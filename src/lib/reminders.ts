import type { Invoice, ReminderRead } from '../db/db.ts'
export const reminderDays = [-2, -1, 1, 2] as const

export function reminderSettings(dueDate?: string, enabled?: boolean, offsets?: number[]) {
  return {
    remindersEnabled: Boolean(dueDate) && (enabled ?? true),
    reminderOffsets: reminderDays.filter(day => offsets === undefined || offsets.includes(day)),
  }
}

export function reminderLabel(day: number) {
  return day > 0 ? `J+${day}` : `J${day}`
}

export const readId = (userId: string, invoiceId: string, offset: number) =>
  JSON.stringify([userId, invoiceId, offset])

export function banguiDate(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Bangui', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function invoiceReminders(invoices: Invoice[], reads: ReminderRead[], userId: string, today: string) {
  const seen = new Set(reads.filter(r => r.userId === userId).map(r => r.id))
  return invoices.flatMap(invoice => {
    if (!invoice.id || !invoice.dueDate || !invoice.remindersEnabled || invoice.deletedAt) return []
    const offset = (Date.parse(today) - Date.parse(invoice.dueDate.slice(0, 10))) / 86400000
    if (!Number.isInteger(offset) || offset < -2) return []
    if (offset !== 0 && offset <= 2 && !(invoice.reminderOffsets ?? reminderDays as readonly number[]).includes(offset)) return []
    const id = readId(userId, invoice.id, offset)
    return [{ id, invoiceId: invoice.id, invoice, offset, read: seen.has(id) }]
  }).sort((a,b) => a.offset - b.offset || a.invoice.number.localeCompare(b.invoice.number))
}
export type InvoiceReminder = ReturnType<typeof invoiceReminders>[number]
