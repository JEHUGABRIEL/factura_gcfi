import TableActions from '../components/TableActions'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import PageTitle from '../components/PageTitle'
import { Package as TitleIcon } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Plus, Trash2, Upload } from 'lucide-react'
import ConfirmModal from '../components/ConfirmModal'
import CatalogImportModal from '../components/CatalogImportModal'
import { db, uuid } from '../db/db'
import type { Product } from '../db/db'
import { showToast } from '../lib/toast'

type FormState = {
  name: string
  description: string
  unitPrice: string
  unit: string
}

const emptyForm: FormState = {
  name: '',
  description: '',
  unitPrice: '',
  unit: '',
}

const fieldClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

const priceFormatter = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 0,
})

function formatPrice(value: number): string {
  return `${priceFormatter.format(value)} FCFA`
}

export default function Products() {
  const products = useLiveQuery(async () => {
    const rows = await db.products.orderBy('name').toArray()
    return rows.filter((product) => !product.deletedAt)
  }, [])

  const [search, setSearch] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setIsFormOpen(true)
  }

  function openEdit(product: Product) {
    setEditing(product)
    setForm({
      name: product.name,
      description: product.description ?? '',
      unitPrice: String(product.unitPrice),
      unit: product.unit ?? '',
    })
    setIsFormOpen(true)
  }

  function closeForm() {
    setIsFormOpen(false)
    setEditing(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = form.name.trim()
    if (!name) {
      showToast({ type: 'error', message: 'Le nom est requis.' })
      return
    }

    const unitPrice = Number(form.unitPrice.replace(',', '.'))
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      showToast({
        type: 'error',
        message: 'Le prix unitaire doit être un nombre supérieur à 0.',
      })
      return
    }

    setSaving(true)
    try {
      const product: Product = {
        id: editing?.id ?? uuid(),
        name,
        description: form.description.trim() || undefined,
        unitPrice,
        unit: form.unit.trim() || undefined,
        createdAt: editing?.createdAt ?? new Date().toISOString(),
        syncStatus: 'pending',
      }
      await db.products.put(product)
      closeForm()
    } catch (err) {
      showToast({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Enregistrement impossible.',
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    const product = deleteTarget
    if (!product?.id) return

    try {
      // Suppression douce : nécessaire pour propager l'effacement.
      await db.products.update(product.id, {
        deletedAt: new Date().toISOString(),
        syncStatus: 'pending',
      })
      setDeleteTarget(null)
    } catch (err) {
      showToast({
        type: 'error',
        message: err instanceof Error ? err.message : 'Suppression impossible.',
      })
    }
  }

  const term = search.trim().toLowerCase()
  const visibleProducts = (products ?? []).filter(
    (product) => !term || product.name.toLowerCase().includes(term),
  )

  const pagination = usePagination(visibleProducts, search)

  return (
    <div>
      <header className="mb-4">
        <PageTitle icon={TitleIcon}>Produits</PageTitle>
      </header>
      <div className="list-toolbar">
        <input type="search" value={search} onChange={event => setSearch(event.target.value)}
          aria-label="Rechercher un produit par nom" placeholder="Rechercher par nom" className="list-search" />
        <div className="flex flex-wrap gap-2 sm:justify-end">
          <button type="button" onClick={() => setImportOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-stone-300 bg-brand-white px-3 py-2 text-sm font-medium hover:bg-brand-gray">
            <Upload size={16} aria-hidden="true" /> Importer
          </button>
          <button type="button" onClick={openCreate} className="list-create">
            <Plus aria-hidden="true" className="h-4 w-4 shrink-0" /> Nouveau produit
          </button>
        </div>
      </div>

      <div className="overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Nom</th>
              <th scope="col" className="px-4 py-3 font-semibold">Description</th>
              <th scope="col" className="px-4 py-3 font-semibold">Prix unitaire (XAF)</th>
              <th scope="col" className="px-4 py-3 font-semibold">Unité</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {products === undefined && (
              <tr role="row">
                <td role="cell" colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {products !== undefined && visibleProducts.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Aucun produit pour le moment.
                </td>
              </tr>
            )}

            {pagination.items.map((product) => (
              <tr role="row"
                key={product.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td role="cell" data-label="Nom" className="px-4 py-3 font-medium">{product.name}</td>
                <td role="cell" data-label="Description" className="px-4 py-3">{product.description ?? '—'}</td>
                <td role="cell" data-label="Prix unitaire" className="px-4 py-3 whitespace-nowrap">
                  {formatPrice(product.unitPrice)}
                </td>
                <td role="cell" data-label="Unité" className="px-4 py-3">{product.unit ?? '—'}</td>
                <td role="cell" data-label="Actions" className="whitespace-nowrap px-4 py-3 text-right">
                  <TableActions>
                    <button
                      type="button"
                      onClick={() => openEdit(product)}
                      aria-label={`Modifier ${product.name}`}
                      title="Modifier"
                      className="mr-2 inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(product)}
                      aria-label={`Supprimer ${product.name}`}
                      title="Supprimer"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-brand-red transition-colors hover:bg-red-50"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </TableActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {products !== undefined && <Pagination {...pagination} showSinglePage />}

      {importOpen && <CatalogImportModal kind="products" onClose={() => setImportOpen(false)} />}

      {isFormOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md ui-modal"
          >
            <h2 className="mb-6 text-xl font-bold text-brand-black">
              {editing ? 'Modifier le produit' : 'Nouveau produit'}
            </h2>

            <label
              htmlFor="product-name"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Nom *
            </label>
            <input
              id="product-name"
              required
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
              className={`${fieldClass} mb-4`}
            />

            <label
              htmlFor="product-description"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Description
            </label>
            <input
              id="product-description"
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
              className={`${fieldClass} mb-4`}
            />

            <label
              htmlFor="product-price"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Prix unitaire (XAF) *
            </label>
            <input
              id="product-price"
              type="number"
              min="0"
              step="any"
              required
              value={form.unitPrice}
              onChange={(event) =>
                setForm({ ...form, unitPrice: event.target.value })
              }
              className={`${fieldClass} mb-4`}
            />

            <label
              htmlFor="product-unit"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Unité
            </label>
            <input
              id="product-unit"
              placeholder="pièce, heure, kg…"
              value={form.unit}
              onChange={(event) => setForm({ ...form, unit: event.target.value })}
              className={`${fieldClass} mb-2`}
            />

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeForm}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Supprimer le produit"
        message={`Supprimer le produit « ${deleteTarget?.name ?? ''} » ? Cette suppression sera propagée à la synchronisation.`}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
