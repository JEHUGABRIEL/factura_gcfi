import { useState } from 'react'

export function usePagination<T>(items: T[], filterKey = '', pageSize = 20) {
  const [selection, setSelection] = useState({ filterKey, page: 1 })
  if (selection.filterKey !== filterKey) setSelection({ filterKey, page: 1 })
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = selection.filterKey === filterKey ? Math.min(selection.page, totalPages) : 1
  return {
    page,
    totalPages,
    count: items.length,
    items: items.slice((page - 1) * pageSize, page * pageSize),
    setPage: (page: number) => setSelection({ filterKey, page }),
  }
}
