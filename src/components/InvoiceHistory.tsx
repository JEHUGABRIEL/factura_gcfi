import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import type { InvoiceHistory } from '../db/db'
import { formatDateTime } from '../lib/format'
import {
  ACTION_LABELS,
  FIELD_LABELS,
  displayValue,
  isBeforeAfter,
  referenceId,
} from '../lib/historyDisplay'
import type { BeforeAfter } from '../lib/historyDisplay'

type Props = {
  invoiceId: string
}

function actionTitle(
  entry: InvoiceHistory,
  invoiceNumbers: Map<string, string>,
): string {
  const label = ACTION_LABELS[entry.action]

  if (entry.action === 'duplicated') {
    const sourceId = referenceId(entry.changes, 'fromInvoiceId')
    const sourceNumber = sourceId ? invoiceNumbers.get(sourceId) : undefined
    return sourceNumber ? `${label} depuis ${sourceNumber}` : label
  }

  if (entry.action === 'converted') {
    const targetId = referenceId(entry.changes, 'toInvoiceId')
    const targetNumber = targetId ? invoiceNumbers.get(targetId) : undefined
    return targetNumber ? `${label} ${targetNumber}` : label
  }

  return label
}

export default function InvoiceHistory({ invoiceId }: Props) {
  const data = useLiveQuery(async () => {
    const entries = await db.invoice_history
      .where('invoiceId')
      .equals(invoiceId)
      .toArray()

    // Du plus ancien au plus récent : la timeline raconte l'histoire du
    // document dans l'ordre où elle s'est déroulée.
    entries.sort(
      (a, b) =>
        a.timestamp.localeCompare(b.timestamp) || (a.id ?? 0) - (b.id ?? 0),
    )

    const relatedIds = new Set<string>()
    for (const entry of entries) {
      const fromId = referenceId(entry.changes, 'fromInvoiceId')
      const toId = referenceId(entry.changes, 'toInvoiceId')
      if (fromId) relatedIds.add(fromId)
      if (toId) relatedIds.add(toId)
    }

    const related =
      relatedIds.size > 0
        ? await db.invoices.bulkGet([...relatedIds])
        : []
    const invoiceNumbers = new Map<string, string>()
    for (const invoice of related) {
      if (invoice?.id) invoiceNumbers.set(invoice.id, invoice.number)
    }

    return { entries, invoiceNumbers }
  }, [invoiceId])

  if (data === undefined) {
    return <p className="text-sm text-gray-500">Chargement de l’historique…</p>
  }

  if (data.entries.length === 0) {
    return (
      <section className="ui-card p-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-brand-black">
          Historique
        </h2>
        <p className="text-sm text-gray-500">
          Aucune action enregistrée pour cette facture.
        </p>
      </section>
    )
  }

  return (
    <section className="ui-card p-4">
      <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-brand-black">
        Historique
      </h2>

      <ol className="ml-1 border-l border-gray-200">
        {data.entries.map((entry) => {
          const changeRows = Object.entries(entry.changes ?? {}).filter(
            (entryChange): entryChange is [string, BeforeAfter] =>
              isBeforeAfter(entryChange[1]),
          )

          return (
            <li
              key={entry.id}
              className="relative mb-6 ml-5 last:mb-0"
            >
              <span
                aria-hidden="true"
                className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-brand-white bg-brand-red"
              />
              <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline">
                <p className="text-sm font-semibold text-brand-black [overflow-wrap:anywhere]">
                  {actionTitle(entry, data.invoiceNumbers)}
                </p>
                <time
                  dateTime={entry.timestamp}
                  className="whitespace-nowrap text-xs text-gray-500"
                >
                  {formatDateTime(entry.timestamp)}
                </time>
              </div>

              {entry.userEmail && (
                <p className="mt-0.5 text-xs text-gray-500 [overflow-wrap:anywhere]">
                  {entry.userEmail}
                </p>
              )}

              {changeRows.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-gray-700">
                  {changeRows.map(([field, change]) => (
                    <li key={field} className="[overflow-wrap:anywhere]">
                      <span className="font-medium text-brand-black">
                        {FIELD_LABELS[field] ?? field} :
                      </span>{' '}
                      <span className="break-words">
                        {displayValue(field, change.before)}
                      </span>{' '}
                      <span aria-hidden="true">→</span>{' '}
                      <span className="break-words">
                        {displayValue(field, change.after)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
