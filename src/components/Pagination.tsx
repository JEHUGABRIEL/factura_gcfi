import { ChevronLeft, ChevronRight } from 'lucide-react'

type Props = { page: number; totalPages: number; count: number; setPage: (page: number) => void; showSinglePage?: boolean }
const button = 'inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-40'

export default function Pagination({ page, totalPages, count, setPage, showSinglePage = false }: Props) {
  if (totalPages === 1 && !showSinglePage) return null
  return (
    <nav aria-label="Pagination des résultats" className="flex flex-wrap items-center justify-between gap-2 px-1 py-3">
      <span aria-live="polite" className="text-sm text-stone-600">Page {page} sur {totalPages} · {count} résultats</span>
      <div className="flex gap-2">
        <button type="button" className={button} disabled={page <= 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft size={16} aria-hidden="true" /> Précédente
        </button>
        <button type="button" className={button} disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
          Suivante <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
