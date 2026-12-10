import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Pencil, Trash2 } from 'lucide-react'
import ConfirmModal from '../components/ConfirmModal'
import { db, uuid } from '../db/db'
import type { Product } from '../db/db'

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
  const [error, setError] = useState<string | null>(null)

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setError(null)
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
    setError(null)
    setIsFormOpen(true)
  }

  function closeForm() {
    setIsFormOpen(false)
    setEditing(null)
    setError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = form.name.trim()
    if (!name) {
      setError('Le nom est requis.')
      return
    }

    const unitPrice = Number(form.unitPrice.replace(',', '.'))
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      setError('Le prix unitaire doit être un nombre supérieur à 0.')
      return
    }

    setSaving(true)
    setError(null)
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
      setError(
        err instanceof Error ? err.message : 'Enregistrement impossible.',
      )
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
      setError(err instanceof Error ? err.message : 'Suppression impossible.')
    }
  }

  const term = search.trim().toLowerCase()
  const visibleProducts = (products ?? []).filter(
    (product) => !term || product.name.toLowerCase().includes(term),
  )

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold text-brand-black">Produits</h1>
        <button
          type="button"
          onClick={openCreate}
          className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          Nouveau produit
        </button>
      </div>

      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Rechercher par nom"
        className={`${fieldClass} mb-4 max-w-sm`}
      />

      {error && <p className="mb-4 text-sm text-brand-red">{error}</p>}

      <div className="overflow-x-auto rounded border border-gray-200 bg-brand-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-brand-gray text-xs uppercase tracking-wide text-brand-black">
            <tr>
              <th className="px-4 py-3 font-semibold">Nom</th>
              <th className="px-4 py-3 font-semibold">Description</th>
              <th className="px-4 py-3 font-semibold">Prix unitaire (XAF)</th>
              <th className="px-4 py-3 font-semibold">Unité</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {products === undefined && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {products !== undefined && visibleProducts.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Aucun produit pour le moment.
                </td>
              </tr>
            )}

            {visibleProducts.map((product) => (
              <tr
                key={product.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td className="px-4 py-3 font-medium">{product.name}</td>
                <td className="px-4 py-3">{product.description ?? '—'}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {formatPrice(product.unitPrice)}
                </td>
                <td className="px-4 py-3">{product.unit ?? '—'}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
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
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-lg bg-brand-white p-6 shadow-xl"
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

            {error && <p className="mt-2 text-sm text-brand-red">{error}</p>}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeForm}
                className="rounded border border-gray-300 px-4 py-2 text-sm font-medium text-brand-black hover:bg-brand-gray"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded bg-brand-red px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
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
