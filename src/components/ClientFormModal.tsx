import { useState } from 'react'
import type { FormEvent } from 'react'
import { db } from '../db/db'
import type { Client } from '../db/db'
import {
  DuplicateClientError,
  checkClientDuplicate,
  createClient,
} from '../lib/clients'
import type { ClientDuplicate } from '../lib/clientDuplicates'
import { canForceClientCreation } from '../lib/permissions'
import { useAuthStore } from '../store/auth'
import { whatsappNumber } from '../lib/whatsapp'

type FormState = {
  name: string
  phone: string
  whatsappPhone: string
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
  const role = useAuthStore((state) => state.userProfile?.role)
  const canForce = canForceClientCreation(role)

  const [form, setForm] = useState<FormState>({
    name: client?.name ?? '',
    phone: client?.phone ?? '',
    whatsappPhone: client?.whatsappPhone ?? '',
    email: client?.email ?? '',
    address: client?.address ?? '',
    nif: client?.nif ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Doublon détecté : la fiche en conflit est proposée à la place. */
  const [duplicate, setDuplicate] = useState<ClientDuplicate | null>(null)

  function update(field: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }))
    setDuplicate(null)
    setError(null)
  }

  /**
   * `force` n'est vrai que depuis le bouton « Créer quand même » : la règle
   * est revérifiée dans `createClient`, un appel direct à l'API reste bloqué
   * pour une secrétaire.
   */
  async function save(force: boolean) {
    const name = form.name.trim()
    if (!name) {
      setError('Le nom est requis.')
      return
    }
    if (form.whatsappPhone.trim() && !whatsappNumber(form.whatsappPhone)) {
      setError('Saisissez un numéro WhatsApp valide.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      if (client) {
        // Édition : le client modifié est exclu de la recherche, sinon il se
        // détecterait lui-même.
        const found = await checkClientDuplicate(
          { name, phone: form.phone },
          db.clients,
          client.id,
        )
        if (found && !(force && canForce)) {
          setDuplicate(found)
          return
        }

        const saved: Client = {
          id: client.id,
          name,
          phone: form.phone.trim() || undefined,
          whatsappPhone: form.whatsappPhone.trim() || undefined,
          email: form.email.trim() || undefined,
          address: form.address.trim() || undefined,
          nif: form.nif.trim() || undefined,
          createdAt: client.createdAt,
          syncStatus: 'pending',
        }
        await db.clients.put(saved)
        onSaved?.(saved)
        onClose()
        return
      }

      // Création et édition passent par la même table Dexie : le client créé
      // depuis la page facture est donc identique à celui créé depuis
      // /clients (même id, même `syncStatus: 'pending'`).
      const saved = await createClient(form, db.clients, { role, force })
      onSaved?.(saved)
      onClose()
    } catch (err) {
      if (err instanceof DuplicateClientError) {
        setDuplicate({ client: err.existing, reason: err.reason })
        return
      }
      setError(
        err instanceof Error ? err.message : 'Enregistrement impossible.',
      )
    } finally {
      setSaving(false)
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void save(false)
  }

  const duplicateLabel = duplicate
    ? `${duplicate.client.name}${duplicate.client.phone ? ` (${duplicate.client.phone})` : ''}`
    : ''

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md ui-modal"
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
          onChange={(event) => update('name', event.target.value)}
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
          onChange={(event) => update('phone', event.target.value)}
          className={`${fieldClass} mb-4`}
        />

        <label htmlFor="client-whatsapp" className="mb-1 block text-sm font-medium text-brand-black">
          WhatsApp <span className="font-normal text-gray-500">(facultatif)</span>
        </label>
        <input
          id="client-whatsapp"
          type="tel"
          autoComplete="off"
          value={form.whatsappPhone}
          onChange={(event) => update('whatsappPhone', event.target.value)}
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
          onChange={(event) => update('email', event.target.value)}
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
          onChange={(event) => update('address', event.target.value)}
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
          onChange={(event) => update('nif', event.target.value)}
          className={`${fieldClass} mb-2`}
        />

        {error && <p className="mt-2 text-sm text-brand-red">{error}</p>}

        {duplicate && (
          <div
            role="alert"
            className="mt-4 rounded border border-brand-red/40 bg-red-50 p-3 text-sm text-brand-black"
          >
            <p className="font-medium">
              Un client similaire existe déjà : {duplicateLabel}.
            </p>
            <p className="mt-1 text-xs text-gray-600">
              {client
                ? canForce
                  ? 'Modifiez la fiche, ou enregistrez quand même.'
                  : 'Modifiez le nom ou le téléphone.'
                : canForce
                  ? 'Utilisez ce client existant ou créez quand même.'
                  : 'Utilisez ce client existant.'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!client && (
                <button
                  type="button"
                  onClick={() => {
                    onSaved?.(duplicate.client)
                    onClose()
                  }}
                  className="rounded bg-brand-black px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                >
                  Utiliser ce client
                </button>
              )}
              {canForce && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save(true)}
                  className="rounded-lg bg-brand-red px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {client ? 'Enregistrer quand même' : 'Créer quand même'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDuplicate(null)}
                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-brand-black hover:bg-brand-gray"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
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
  )
}
