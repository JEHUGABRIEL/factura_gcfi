import { useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { useAuthStore } from '../store/auth'
import { banguiDate, invoiceReminders } from '../lib/reminders'
import type { InvoiceReminder } from '../lib/reminders'
import { showToast } from '../lib/toast'

export function useReminders() {
  const profile = useAuthStore(s => s.userProfile)
  const userId = profile?.disabled ? undefined : profile?.id
  const [today, setToday] = useState(banguiDate)
  useEffect(() => {
    const refresh = () => setToday(banguiDate())
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const items = useLiveQuery(async () => {
    if (!userId) return []
    const [invoices, reads] = await Promise.all([db.invoices.toArray(), db.reminder_reads.where('userId').equals(userId).toArray()])
    return invoiceReminders(invoices, reads, userId, today)
  }, [userId, today]) ?? []
  async function markRead(rows: InvoiceReminder[]) {
    if (!userId) return
    const readAt = new Date().toISOString()
    try {
      await db.reminder_reads.bulkPut(rows.filter(r => !r.read).map(r => ({
        id: r.id, invoiceId: r.invoiceId, offset: r.offset, userId, readAt, syncStatus: 'pending',
      })))
    } catch {
      showToast({ type: 'error', message: 'Impossible d’enregistrer la lecture du rappel.' })
    }
  }
  return { items, markRead }
}
