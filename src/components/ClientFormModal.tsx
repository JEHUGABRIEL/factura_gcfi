import { useEffect, useId, useRef, useState } from 'react'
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
  'mt-1 block w-full min-w-0 rounded border border-gray-300 bg-brand-white px-2 py-1.5 text-sm text-brand-black outline-none focus:border-brand-red'

export default function ClientFormModal({ client, onClose, onSaved }: Props) {
  const role = useAuthStore((state) => state.userProfile?.role)
  const canForce = canForceClientCreation(role)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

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
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); if (!saving) onClose() }}
      className="m-auto w-[calc(100%-1rem)] max-w-lg rounded-2xl bg-transparent p-0 backdrop:bg-black/50 sm:w-[calc(100%-2rem)]">
      <form
        onSubmit={handleSubmit}
        className="ui-modal !p-3 sm:!p-4"
      >
        <h2 id={titleId} className="mb-3 text-lg font-bold text-brand-black">
          {client ? 'Modifier le client' : 'Nouveau client'}
        </h2>

        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
          {([
            ['name', 'Nom *', 'text', 'organization'],
            ['nif', 'NIF', 'text', 'off'],
            ['phone', 'Téléphone', 'tel', 'tel'],
            ['whatsappPhone', 'WhatsApp', 'tel', 'off'],
            ['email', 'Email', 'email', 'email'],
            ['address', 'Adresse', 'text', 'street-address'],
          ] as const).map(([field, label, type, autoComplete]) => (
            <label key={field} className="block min-w-0 text-sm font-medium text-brand-black">
              {label}
              <input type={type} autoComplete={autoComplete} required={field === 'name'}
                value={form[field]} onChange={event => update(field, event.target.value)}
                className={fieldClass} />
            </label>
          ))}
        </div>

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

        <div className="sticky bottom-0 mt-3 flex flex-wrap justify-end gap-2 bg-white pt-2">
          <button
            type="button"
            disabled={saving}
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
    </dialog>
  )
}
