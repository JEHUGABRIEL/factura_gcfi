import { useEffect, useId, useRef, useState } from 'react'
import { Download, Upload, X } from 'lucide-react'
import { catalogTemplate, commitCatalogImport, matchingCatalogTables, previewCatalogImport } from '../lib/catalogImport'
import type { CatalogImportRow, CatalogKind } from '../lib/catalogImport'
import { readImportTables } from '../lib/importTables'
import type { ImportTable } from '../lib/importTables'
import { usePagination } from '../hooks/usePagination'
import { useAuthStore } from '../store/auth'
import { formatAmount } from '../lib/format'
import Pagination from './Pagination'

const secondaryButton = 'inline-flex min-h-9 items-center gap-2 rounded-lg border border-stone-300 px-3 py-1.5 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50'

export default function CatalogImportModal({ kind, onClose }: { kind: CatalogKind; onClose: () => void }) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tables, setTables] = useState<ImportTable[]>([])
  const [selected, setSelected] = useState(0)
  const [rows, setRows] = useState<CatalogImportRow[]>([])
  const [version, setVersion] = useState(0)
  const [imported, setImported] = useState(false)
  const [problemsOnly, setProblemsOnly] = useState(false)
  const count = rows.filter(row => row.state === 'ready').length
  const duplicates = rows.filter(row => row.state === 'duplicate').length
  const invalid = rows.length - count - duplicates
  const page = usePagination(problemsOnly ? rows.filter(row => row.state !== 'ready') : rows, `${version}-${problemsOnly}`, 10)
  const table = tables[selected]
  const clientMode = kind === 'clients'

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([catalogTemplate(kind)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = clientMode ? 'modele-clients.csv' : 'modele-produits.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async function newPreview(next: ImportTable) {
    setRows(await previewCatalogImport(kind, next))
    setVersion(value => value + 1)
  }

  async function loadFile(file: File) {
    setBusy(true)
    setError('')
    setImported(false)
    setTables([])
    setRows([])
    setSelected(0)
    setProblemsOnly(false)
    try {
      const candidates = matchingCatalogTables(kind, await readImportTables(file))
      if (!candidates.length) throw new Error(clientMode
        ? 'Aucun tableau avec la colonne « Nom ». Utilisez le modèle comme exemple.'
        : 'Aucun tableau avec les colonnes « Nom » et « Prix unitaire ». Utilisez le modèle comme exemple.')
      await newPreview(candidates[0])
      setTables(candidates)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Lecture du fichier impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function chooseTable(index: number) {
    setSelected(index)
    setRows([])
    setError('')
    setBusy(true)
    setProblemsOnly(false)
    try {
      await newPreview(tables[index])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Lecture du tableau impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmImport() {
    if (!table || !count || busy || imported) return
    const { session, userProfile } = useAuthStore.getState()
    if (!session || userProfile?.disabled || userProfile?.mustChangePassword) {
      setError('Reconnectez-vous avec un compte autorisé pour importer ces données.')
      return
    }
    setBusy(true)
    setError('')
    try {
      setRows(await commitCatalogImport(kind, table, rows))
      setImported(true)
      setVersion(value => value + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Import impossible. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
      className="m-auto w-[calc(100%-1rem)] max-w-2xl rounded-2xl bg-transparent p-0 backdrop:bg-black/50">
      <section className="ui-modal space-y-4">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-brand-black">Importer des {clientMode ? 'clients' : 'produits'}</h2>
            <p className="mt-1 text-sm text-stone-600">
              Choisissez un CSV, un classeur Excel ou un document Word contenant un tableau avec des en-têtes.
            </p>
          </div>
          <button type="button" title="Fermer" aria-label="Fermer" disabled={busy}
            onClick={onClose} className="rounded p-2 hover:bg-stone-100 disabled:opacity-50">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        {!imported && (
          <div className="flex flex-wrap gap-2">
            <label className={`${secondaryButton} cursor-pointer focus-within:ring-2 focus-within:ring-brand-red`}>
              <Upload size={16} aria-hidden="true" />
              Choisir un fichier
              <input type="file" accept=".csv,.xlsx,.docx" className="sr-only" disabled={busy}
                onChange={event => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void loadFile(file)
                }} />
            </label>
            <button type="button" onClick={downloadTemplate} className={secondaryButton} disabled={busy}>
              <Download size={16} aria-hidden="true" /> Modèle CSV
            </button>
          </div>
        )}

        {tables.length > 1 && !imported && (
          <label className="block text-sm font-medium">Tableau à importer
            <select value={selected} disabled={busy} onChange={event => void chooseTable(Number(event.target.value))}
              className="mt-1 block w-full rounded-lg border border-stone-300 p-2">
              {tables.map((candidate, index) => <option key={index} value={index}>{candidate.name}</option>)}
            </select>
          </label>
        )}

        {busy && <p role="status" className="text-sm text-stone-600">Traitement en cours…</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-brand-red">{error}</p>}

        {table && !busy && !error && rows.length === 0 && (
          <p role="status" className="text-sm text-stone-600">Aucune ligne à importer sous les en-têtes.</p>
        )}

        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm font-medium">
                {count} {imported ? 'créé(s)' : 'à créer'} · {duplicates} doublon(s) · {invalid} en erreur
              </p>
              {(duplicates > 0 || invalid > 0) && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={problemsOnly} onChange={event => setProblemsOnly(event.target.checked)} />
                Doublons et erreurs
              </label>}
            </div>
            <div className="overflow-x-auto rounded-lg border border-stone-200">
              <table className="w-full text-left text-sm">
                <thead className="ui-table-head">
                  <tr><th scope="col" className="p-2">Ligne</th><th scope="col" className="p-2">Nom</th><th scope="col" className="p-2">Résultat</th></tr>
                </thead>
                <tbody>
                  {page.items.map(row => (
                    <tr key={row.line} className="border-t border-stone-100">
                      <td className="p-2 align-top tabular-nums">{row.line}</td>
                      <td className="p-2 align-top [overflow-wrap:anywhere]">
                        <span className="font-medium">{row.name || '—'}</span>
                        {row.state === 'ready' && (
                          <p className="mt-0.5 text-xs text-stone-600">
                            {row.kind === 'clients'
                              ? [row.input.phone, row.input.whatsappPhone, row.input.email, row.input.address, row.input.nif].filter(Boolean).join(' · ')
                              : [formatAmount(row.input.unitPrice), row.input.unit, row.input.description].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      <td className="p-2 align-top [overflow-wrap:anywhere]">
                        {row.state === 'ready' ? (imported ? 'Créé' : 'Prêt à importer')
                          : <span className={row.state === 'invalid' ? 'text-brand-red' : 'text-stone-600'}>{row.reason}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...page} />
          </div>
        )}
        {imported && count > 0 && <p className="text-sm text-stone-600">Les nouvelles fiches seront envoyées à la prochaine synchronisation.</p>}

        <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 bg-white pt-2">
          <button type="button" onClick={onClose} disabled={busy} className={secondaryButton}>{imported ? 'Fermer' : 'Annuler'}</button>
          {!imported && <button type="button" disabled={busy || !count} onClick={() => void confirmImport()}
            className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            Importer {count ? `${count} fiche(s)` : ''}
          </button>}
        </footer>
      </section>
    </dialog>
  )
}
