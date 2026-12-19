import TableActions from '../components/TableActions'
import Pagination from '../components/Pagination'
import { usePagination } from '../hooks/usePagination'
import { useConfirmation } from '../hooks/useConfirmation'
import PageTitle from '../components/PageTitle'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { mfaErrorMessage, normalizeTotpCode, verifiedTotpFactors } from '../lib/mfa'
import { supabase } from '../lib/supabase'
import { KeyRound, Mail, UserCheck, UserCog, UserPlus, UserX } from 'lucide-react'
import CopyIcon from '../components/CopyIcon'
import { formatDate } from '../lib/format'
import {
  canChangeUserRole,
  canResetUserPassword,
  canToggleUserDisabled,
  ROLE_BADGE_CLASS,
  ROLE_LABELS,
  ROLE_OPTIONS,
} from '../lib/roles'
import type { ManagedUser, UserRole } from '../lib/roles'
import {
  createManagedUser,
  fetchManagedUsers,
  resetManagedUserPassword,
  sendPasswordReset,
  setManagedUserDisabled,
  updateManagedUserRole,
} from '../lib/users'
import { isValidEmail } from '../lib/userProfiles'
import { useAuthStore } from '../store/auth'

const fieldClass =
  'w-full rounded border border-gray-300 bg-brand-white px-3 py-2 text-sm text-brand-black outline-none focus:border-brand-red'

type Notice = {
  type: 'success' | 'error'
  message: string
}

type CreateForm = {
  email: string
  fullName: string
  role: UserRole
}

type Credentials = {
  email: string
  temporaryPassword: string
  reset?: boolean
}

const emptyCreateForm: CreateForm = {
  email: '',
  fullName: '',
  role: 'secretary',
}

const mfaRequiredMessage = 'Vérifiez votre second facteur pour continuer.'
let pendingCreate: { userId: string; form: CreateForm } | undefined

useAuthStore.subscribe((state, previous) => {
  if (state.session?.user.id !== previous.session?.user.id) pendingCreate = undefined
})

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export default function Users() {
  const { confirm, confirmationModal } = useConfirmation()
  const currentProfile = useAuthStore((state) => state.userProfile)
  const isSuperadmin = currentProfile?.role === 'superadmin'
  const signOut = useAuthStore((state) => state.signOut)

  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)

  const [resumedCreate] = useState(() =>
    pendingCreate?.userId === currentProfile?.id ? pendingCreate : undefined,
  )
  const [isCreateOpen, setIsCreateOpen] = useState(Boolean(resumedCreate))
  const [createForm, setCreateForm] = useState<CreateForm>(resumedCreate?.form ?? emptyCreateForm)
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [needsMfa, setNeedsMfa] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [needsEnrollment, setNeedsEnrollment] = useState(false)
  const [credentials, setCredentials] = useState<Credentials | null>(null)

  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null)
  const [selectedRole, setSelectedRole] = useState<UserRole>('secretary')
  const [roleError, setRoleError] = useState<string | null>(null)
  const [savingRole, setSavingRole] = useState(false)

  const [busyUserId, setBusyUserId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    fetchManagedUsers()
      .then((rows) => {
        if (!cancelled) {
          setUsers(rows)
          setLoadError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            errorMessage(err, 'Impossible de charger les utilisateurs.'),
          )
          setUsers((current) => current ?? [])
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [refreshToken])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  function refresh() {
    setLoading(true)
    setLoadError(null)
    setRefreshToken((value) => value + 1)
  }

  useEffect(() => {
    if (resumedCreate && pendingCreate === resumedCreate) pendingCreate = undefined
  }, [resumedCreate])

  function openCreate() {
    setCreateForm(emptyCreateForm)
    setCreateError(null)
    setNeedsMfa(false)
    setNeedsEnrollment(false)
    setMfaCode('')
    setIsCreateOpen(true)
  }

  function closeCreate() {
    if (creating) return
    pendingCreate = undefined
    setIsCreateOpen(false)
    setCreateError(null)
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creating) return
    if (needsMfa) {
      if (mfaCode.length !== 6 || !currentProfile) return
      setCreating(true)
      setCreateError(null)
      try {
        const { data, error } = await supabase.auth.mfa.listFactors()
        if (error) throw error
        const [factor] = verifiedTotpFactors(data?.all)
        if (!factor) {
          setNeedsEnrollment(true)
          return
        }
        // Le renouvellement du JWT peut remonter la page protégée.
        pendingCreate = { userId: currentProfile.id, form: createForm }
        const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: mfaCode })
        if (verifyError) throw verifyError
        setNeedsMfa(false)
      } catch (error) {
        pendingCreate = undefined
        setCreateError(mfaErrorMessage(error))
      } finally {
        setMfaCode('')
        setCreating(false)
      }
      return
    }
    pendingCreate = undefined

    const email = createForm.email.trim()
    const fullName = createForm.fullName.trim()

    if (!isValidEmail(email)) {
      setCreateError('Saisissez une adresse email valide.')
      return
    }
    if (!fullName) {
      setCreateError('Le nom complet est requis.')
      return
    }

    setCreating(true)
    setCreateError(null)
    try {
      const created = await createManagedUser({
        email,
        fullName,
        role: createForm.role,
      })
      setIsCreateOpen(false)
      setCredentials(created)
      setNotice({
        type: 'success',
        message: `Utilisateur ${created.email} créé.`,
      })
      refresh()
    } catch (err) {
      const message = errorMessage(err, 'Création impossible.')
      setNeedsMfa(message === mfaRequiredMessage)
      setCreateError(message)
    } finally {
      setCreating(false)
    }
  }

  function openRole(user: ManagedUser) {
    setEditingUser(user)
    setSelectedRole(user.role)
    setRoleError(null)
  }

  function closeRole() {
    if (savingRole) return
    setEditingUser(null)
    setRoleError(null)
  }

  async function handleRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingUser) return

    if (!canChangeUserRole(currentProfile, editingUser, selectedRole)) {
      setRoleError('Vous ne pouvez pas attribuer ce rôle à cet utilisateur.')
      return
    }

    setSavingRole(true)
    setRoleError(null)
    try {
      await updateManagedUserRole(editingUser.id, selectedRole)
      setEditingUser(null)
      setNotice({ type: 'success', message: 'Rôle mis à jour.' })
      refresh()
    } catch (err) {
      setRoleError(errorMessage(err, 'Modification du rôle impossible.'))
    } finally {
      setSavingRole(false)
    }
  }

  async function handleToggleDisabled(user: ManagedUser) {
    const nextDisabled = !user.disabled

    if (!canToggleUserDisabled(user, nextDisabled, users ?? [])) {
      setNotice({
        type: 'error',
        message: 'Impossible de désactiver le dernier superadmin actif.',
      })
      return
    }

    if (
      nextDisabled &&
      !await confirm({
      title: "Désactiver le compte",
      message: `Désactiver le compte de ${user.fullName || user.email} ? L'utilisateur ne pourra plus se connecter.`,
      confirmLabel: "Désactiver",
      variant: "danger",
    })
    ) {
      return
    }

    setBusyUserId(user.id)
    try {
      await setManagedUserDisabled(user.id, nextDisabled)
      setNotice({
        type: 'success',
        message: nextDisabled ? 'Compte désactivé.' : 'Compte réactivé.',
      })
      if (user.id === currentProfile?.id) {
        await signOut()
        return
      }
      refresh()
    } catch (err) {
      setNotice({
        type: 'error',
        message: errorMessage(err, 'Modification du compte impossible.'),
      })
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleTemporaryPassword(user: ManagedUser) {
    if (!canResetUserPassword(currentProfile, user) || busyUserId) return
    if (!await confirm({
      title: 'Réinitialiser le mot de passe',
      message: `Créer un mot de passe temporaire pour ${user.fullName || user.email} ? Ses sessions actuelles seront révoquées.`,
      confirmLabel: 'Réinitialiser',
      variant: 'danger',
    })) return

    setBusyUserId(user.id)
    try {
      const reset = await resetManagedUserPassword(user.id)
      setCredentials({ ...reset, reset: true })
    } catch (err) {
      setNotice({
        type: 'error',
        message: errorMessage(err, 'Réinitialisation du mot de passe impossible.'),
      })
    } finally {
      setBusyUserId(null)
    }
  }

  async function handleResetPassword(user: ManagedUser) {
    if (!user.email) {
      setNotice({
        type: 'error',
        message: "Cet utilisateur n'a pas d'adresse email.",
      })
      return
    }

    setBusyUserId(user.id)
    try {
      await sendPasswordReset(user.email)
      setNotice({
        type: 'success',
        message: `Un email de réinitialisation a été envoyé à ${user.email}.`,
      })
    } catch (err) {
      setNotice({
        type: 'error',
        message: errorMessage(
          err,
          "Envoi de l'email de réinitialisation impossible.",
        ),
      })
    } finally {
      setBusyUserId(null)
    }
  }

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      setNotice({ type: 'success', message: `${label} copié.` })
    } catch {
      setNotice({
        type: 'error',
        message: 'Copie impossible. Sélectionnez le texte manuellement.',
      })
    }
  }

  const term = search.trim().toLowerCase()
  const visibleUsers = (users ?? []).filter(
    (user) =>
      (isSuperadmin || user.role === 'secretary') &&
      (!term || user.email.toLowerCase().includes(term) || user.fullName.toLowerCase().includes(term)),
  )

  const pagination = usePagination(visibleUsers, search)

  return (
    <div>
      <header className="mb-4">
        <PageTitle icon={UserCog}>Utilisateurs</PageTitle>
        <p className="mt-2 text-sm text-stone-600">
          {isSuperadmin
            ? 'Gérez les accès, les rôles et les mots de passe de votre équipe.'
            : 'Réinitialisez le mot de passe des secrétaires.'}
        </p>
      </header>
      <div className="mb-3 grid gap-2 sm:flex sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label="Rechercher par nom ou email"
          placeholder="Rechercher par nom ou email"
          className={`${fieldClass} min-h-11 rounded-lg sm:max-w-sm`}
        />
        {isSuperadmin && <button
          type="button"
          onClick={openCreate}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0" />
          Ajouter un utilisateur
        </button>}
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`fixed left-4 right-4 top-[calc(max(0.5rem,env(safe-area-inset-top))+3.5rem)] z-[60] rounded px-4 py-3 text-sm font-semibold text-white shadow-lg sm:left-auto sm:max-w-sm lg:top-4 ${
            notice.type === 'success' ? 'bg-green-600' : 'bg-brand-red'
          }`}
        >
          {notice.message}
        </div>
      )}

      {loadError && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-brand-red">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={refresh}
            className="font-semibold underline underline-offset-2"
          >
            Réessayer
          </button>
        </div>
      )}

      <div className="overflow-x-auto ui-card">
        <table role="table" className="mobile-card-table users-table w-full text-left text-sm">
          <thead role="rowgroup" className="ui-table-head">
            <tr role="row">
              <th scope="col" className="px-4 py-3 font-semibold">Email</th>
              <th scope="col" className="px-4 py-3 font-semibold">Nom complet</th>
              <th scope="col" className="px-4 py-3 font-semibold">Rôle</th>
              <th scope="col" className="px-4 py-3 font-semibold">Créé le</th>
              <th scope="col" className="px-4 py-3 font-semibold">Statut</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {loading && users === null && (
              <tr role="row">
                <td role="cell" colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  Chargement…
                </td>
              </tr>
            )}

            {!loading && !loadError && visibleUsers.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={6} className="px-4 py-6 text-center text-gray-500">
                  {term ? 'Aucun utilisateur ne correspond à la recherche.' : (
                    <>
                      Aucun autre compte visible. Vérifiez votre double authentification dans{' '}
                      <Link className="font-semibold text-brand-red underline" to="/security">Sécurité</Link>.
                    </>
                  )}
                </td>
              </tr>
            )}

            {pagination.items.map((user) => (
              <tr role="row"
                key={user.id}
                className="border-t border-gray-100 text-brand-black"
              >
                <td role="cell" data-label="Email" className="px-4 py-3 font-medium">
                  {user.email || '—'}
                </td>
                <td role="cell" data-label="Nom complet" className="px-4 py-3">{user.fullName}</td>
                <td role="cell" data-label="Rôle" className="whitespace-nowrap px-4 py-3">
                  <span
                    className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${ROLE_BADGE_CLASS[user.role]}`}
                  >
                    {ROLE_LABELS[user.role]}
                  </span>
                </td>
                <td role="cell" data-label="Créé le" className="whitespace-nowrap px-4 py-3">
                  {formatDate(user.createdAt)}
                </td>
                <td role="cell" data-label="Statut" className="whitespace-nowrap px-4 py-3">
                  <span
                    className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${
                      user.disabled
                        ? 'bg-red-100 text-brand-red'
                        : 'bg-green-100 text-green-800'
                    }`}
                  >
                    {user.disabled ? 'Désactivé' : 'Actif'}
                  </span>
                </td>
                <td role="cell" data-label="Actions" className="whitespace-nowrap px-4 py-3">
                  <TableActions>
                    {canChangeUserRole(currentProfile, user, user.role) && <button
                      type="button"
                      onClick={() => openRole(user)}
                      aria-label={`Modifier le rôle de ${user.fullName}`}
                      title="Modifier le rôle"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black"
                    >
                      <UserCog aria-hidden="true" className="h-4 w-4" />
                    </button>}
                    {isSuperadmin && <button
                      type="button"
                      onClick={() => void handleToggleDisabled(user)}
                      disabled={busyUserId === user.id}
                      aria-label={`${user.disabled ? 'Réactiver' : 'Désactiver'} ${user.fullName}`}
                      title={user.disabled ? 'Réactiver' : 'Désactiver'}
                      className={`inline-flex h-7 w-7 items-center justify-center rounded align-middle transition-colors hover:bg-brand-gray disabled:opacity-50 ${
                        user.disabled ? 'text-green-700' : 'text-brand-red'
                      }`}
                    >
                      {user.disabled ? (
                        <UserCheck aria-hidden="true" className="h-4 w-4" />
                      ) : (
                        <UserX aria-hidden="true" className="h-4 w-4" />
                      )}
                    </button>}
                    {canResetUserPassword(currentProfile, user) && <button
                      type="button"
                      onClick={() => void handleTemporaryPassword(user)}
                      disabled={busyUserId !== null}
                      aria-label={`Réinitialiser le mot de passe de ${user.fullName || user.email}`}
                      title="Réinitialiser le mot de passe"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black disabled:opacity-50"
                    >
                      <KeyRound aria-hidden="true" className="h-4 w-4" />
                    </button>}
                    {isSuperadmin && <button
                      type="button"
                      onClick={() => void handleResetPassword(user)}
                      disabled={busyUserId === user.id}
                      aria-label={`Envoyer un lien de réinitialisation à ${user.fullName || user.email}`}
                      title="Envoyer un lien de réinitialisation"
                      className="inline-flex h-7 w-7 items-center justify-center rounded align-middle text-gray-500 transition-colors hover:bg-brand-gray hover:text-brand-black disabled:opacity-50"
                    >
                      <Mail aria-hidden="true" className="h-4 w-4" />
                    </button>}
                  </TableActions>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...pagination} />

      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
        >
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md ui-modal"
          >
            <h2
              id="create-user-title"
              className="text-lg font-bold text-brand-black"
            >
              Ajouter un utilisateur
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Un mot de passe temporaire sera généré et affiché une seule fois.
            </p>

            <label
              htmlFor="new-user-email"
              className="mb-1 mt-5 block text-sm font-medium text-brand-black"
            >
              Email *
            </label>
            <input
              id="new-user-email"
              type="email"
              autoComplete="email"
              required
              value={createForm.email}
              onChange={(event) =>
                setCreateForm({ ...createForm, email: event.target.value })
              }
              className={`${fieldClass} mb-4`}
            />

            <label
              htmlFor="new-user-name"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Nom complet *
            </label>
            <input
              id="new-user-name"
              required
              value={createForm.fullName}
              onChange={(event) =>
                setCreateForm({ ...createForm, fullName: event.target.value })
              }
              className={`${fieldClass} mb-4`}
            />

            <label
              htmlFor="new-user-role"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Rôle
            </label>
            <select
              id="new-user-role"
              value={createForm.role}
              onChange={(event) =>
                setCreateForm({
                  ...createForm,
                  role: event.target.value as UserRole,
                })
              }
              className={fieldClass}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {createError && (
              <p className="mt-4 text-sm text-brand-red">{createError}</p>
            )}
            {needsMfa && (
              <div className="mt-4">
                {needsEnrollment ? (
                  <Link to="/security" className="text-sm text-brand-red underline">Configurer le MFA dans Sécurité</Link>
                ) : (
                  <label className="block text-sm font-medium">
                    Code MFA à six chiffres
                    <input className={fieldClass} inputMode="numeric" autoComplete="one-time-code"
                      value={mfaCode} onChange={event => setMfaCode(normalizeTotpCode(event.target.value))} />
                  </label>
                )}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeCreate}
                disabled={creating}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={creating || (needsMfa && (needsEnrollment || mfaCode.length !== 6))}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {creating ? 'Traitement…' : needsMfa ? 'Vérifier le code' : 'Créer le compte'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-role-title"
        >
          <form
            onSubmit={handleRole}
            className="w-full max-w-md ui-modal"
          >
            <h2 id="edit-role-title" className="text-lg font-bold text-brand-black">
              Modifier le rôle
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {editingUser.fullName} · {editingUser.email || '—'}
            </p>

            <label
              htmlFor="edit-user-role"
              className="mb-1 mt-5 block text-sm font-medium text-brand-black"
            >
              Rôle
            </label>
            <select
              id="edit-user-role"
              value={selectedRole}
              onChange={(event) =>
                setSelectedRole(event.target.value as UserRole)
              }
              className={fieldClass}
            >
              {ROLE_OPTIONS.filter((option) => option.value !== 'superadmin').map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            {roleError && (
              <p className="mt-4 text-sm text-brand-red">{roleError}</p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeRole}
                disabled={savingRole}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingRole}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {savingRole ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {credentials && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="credentials-title"
        >
          <div className="w-full max-w-md ui-modal">
            <h2
              id="credentials-title"
              className="text-lg font-bold text-brand-black"
            >
              {credentials.reset ? 'Mot de passe réinitialisé' : 'Compte créé'}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Transmettez ces identifiants à l&apos;utilisateur par un canal
              sûr. Le mot de passe ne sera plus affiché ensuite.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Email
                </p>
                <div className="flex items-center justify-between gap-3 rounded bg-brand-gray px-3 py-2">
                  <code className="break-all text-sm text-brand-black">
                    {credentials.email}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyValue(credentials.email, "L'email")}
                    aria-label="Copier l'email"
                    className="shrink-0 rounded p-1 text-brand-black hover:bg-white"
                  >
                    <CopyIcon />
                  </button>
                </div>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Mot de passe temporaire
                </p>
                <div className="flex items-center justify-between gap-3 rounded bg-brand-gray px-3 py-2">
                  <code className="break-all text-sm text-brand-black">
                    {credentials.temporaryPassword}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue(
                        credentials.temporaryPassword,
                        'Le mot de passe',
                      )
                    }
                    aria-label="Copier le mot de passe temporaire"
                    className="shrink-0 rounded p-1 text-brand-black hover:bg-white"
                  >
                    <CopyIcon />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setCredentials(null)}
                className="rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                J&apos;ai noté les identifiants
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmationModal}
    </div>
  )
}
