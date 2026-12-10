import { useState } from 'react'
import type { FormEvent } from 'react'
import { db } from '../db/db'
import type { Client } from '../db/db'
import { createClient } from '../lib/clients'

type FormState = {
  name: string
  phone: string
  email: string
  address: string
  nif: string
}

type Props = {
  /** Client à modifier, ou null pour une création. */
  client: Client | null
  onClose: () => void
  onSaved?: (client: Client) => void
}

const fieldClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

export default function ClientFormModal({ client, onClose, onSaved }: Props) {
  const [form, setForm] = useState<FormState>({
    name: client?.name ?? '',
    phone: client?.phone ?? '',
    email: client?.email ?? '',
    address: client?.address ?? '',
    nif: client?.nif ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = form.name.trim()
    if (!name) {
      setError('Le nom est requis.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      // Création et édition passent par la même table Dexie : le client créé
      // depuis la page facture est donc identique à celui créé depuis
      // /clients (même id, même `syncStatus: 'pending'`).
      const saved: Client = client
        ? {
            id: client.id,
            name,
            phone: form.phone.trim() || undefined,
            email: form.email.trim() || undefined,
            address: form.address.trim() || undefined,
            nif: form.nif.trim() || undefined,
            createdAt: client.createdAt,
            syncStatus: 'pending',
          }
        : await createClient(form, db.clients)

      if (client) await db.clients.put(saved)

      onSaved?.(saved)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Enregistrement impossible.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-lg bg-brand-white p-6 shadow-xl"
      >
        <h2 className="mb-6 text-xl font-bold text-brand-black">
          {client ? 'Modifier le client' : 'Nouveau client'}
        </h2>

        <label
          htmlFor="client-name"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Nom *
        </label>
        <input
          id="client-name"
          required
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          className={`${fieldClass} mb-4`}
        />

        <label
          htmlFor="client-phone"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Téléphone
        </label>
        <input
          id="client-phone"
          type="tel"
          value={form.phone}
          onChange={(event) => setForm({ ...form, phone: event.target.value })}
          className={`${fieldClass} mb-4`}
        />

        <label
          htmlFor="client-email"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Email
        </label>
        <input
          id="client-email"
          type="email"
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
          className={`${fieldClass} mb-4`}
        />

        <label
          htmlFor="client-address"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Adresse
        </label>
        <input
          id="client-address"
          value={form.address}
          onChange={(event) => setForm({ ...form, address: event.target.value })}
          className={`${fieldClass} mb-4`}
        />

        <label
          htmlFor="client-nif"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          NIF
        </label>
        <input
          id="client-nif"
          value={form.nif}
          onChange={(event) => setForm({ ...form, nif: event.target.value })}
          className={`${fieldClass} mb-2`}
        />

        {error && <p className="mt-2 text-sm text-brand-red">{error}</p>}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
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
  )
}
