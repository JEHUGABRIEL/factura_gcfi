import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { db } from '../db/db.ts'
import { reminderSettings, invoiceReminders, banguiDate } from './reminders.ts'

test('les choix de rappel persistent après réouverture de la base locale', async () => {
  const dueDate = '2026-12-16'
  await db.invoices.add({
    id: 'rappel', number: 'TEST', documentType: 'invoice', clientType: 'registered',
    clientSnapshot: { name: 'Test', createdAt: '2026-12-11', syncStatus: 'pending' },
    date: '2026-12-11', dueDate, ...reminderSettings(dueDate), lines: [],
    subtotal: 0, discount: 0, vatAmount: 0, total: 0, status: 'draft',
    createdAt: '2026-12-11', updatedAt: '2026-12-11', syncStatus: 'pending',
  })
  const original = await db.invoices.get('rappel')
  assert.equal(original?.remindersEnabled, true)
  assert.deepEqual(original?.reminderOffsets, [-2,-1,1,2])
  await db.invoices.update('rappel', reminderSettings(dueDate, false, [-1,2]))
  db.close()
  await db.open()
  const saved = await db.invoices.get('rappel')
  assert.equal(saved?.remindersEnabled, false)
  assert.deepEqual(saved?.reminderOffsets, [-1,2])
  await db.delete()
})

test('cloche et onglets : J-1, aujourd’hui, J+2 et lecture personnelle persistée', async () => {
  const invoice = {
    id: 'r', number: 'R1', date: '2026-12-01', dueDate: '2026-12-12',
    documentType: 'invoice', clientType: 'registered', clientSnapshot: {name: 'Test', createdAt: '', syncStatus: 'synced'},
    lines: [], subtotal: 100, discount: 0, vatAmount: 0, total: 100,
    status: 'sent', createdAt: '', updatedAt: '', syncStatus: 'synced', remindersEnabled: true,
  } as const
  const invoices = [{...invoice, lines: []}]
  assert.equal(banguiDate(new Date('2026-12-10T23:05:00Z')), '2026-12-11')
  const [soon] = invoiceReminders(invoices, [], 'secretaire', '2026-12-11')
  assert.equal(soon.offset, -1)
  await db.open()
  await db.reminder_reads.put({ id: soon.id, userId: 'secretaire', invoiceId: 'r', offset: -1, readAt: '2026-12-11', syncStatus: 'pending' })
  const reads = await db.reminder_reads.toArray()
  assert.equal(invoiceReminders(invoices, reads, 'secretaire', '2026-12-11').filter(r => !r.read).length, 0)
  assert.equal(invoiceReminders(invoices, reads, 'admin', '2026-12-11')[0].read, false)
  assert.equal(invoiceReminders(invoices, reads, 'secretaire', '2026-12-12')[0].offset, 0)
  assert.equal(invoiceReminders(invoices, reads, 'secretaire', '2026-12-14')[0].offset, 2)
  assert.equal(invoiceReminders(invoices, reads, 'secretaire', '2026-12-18')[0].offset, 6)
  assert.deepEqual(invoiceReminders([{...invoices[0], remindersEnabled: false}], reads, 'admin', '2026-12-11'), [])
  await db.delete()
})

test('planification push : 9h et 18h à Bangui, plus de passage à 5h', () => {
  const scripts = [
    readFileSync(new URL('../../supabase/push-cron.sql', import.meta.url), 'utf8'),
    readFileSync(
      new URL(
        '../../supabase/migrations/20261212008200_push_reminders_hours.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  ]

  for (const sql of scripts) {
    // 9h et 18h à Bangui (UTC+1) = 08:00 et 17:00 UTC.
    assert.match(
      sql,
      /cron\.schedule\('send-push-reminders-daily','0 8,17 \* \* \*'/,
    )
    assert.doesNotMatch(sql, /'0 4 \* \* \*'/, 'plus aucune planification à 5h')
  }
})
