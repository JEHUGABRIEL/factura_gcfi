import AppBrand from '../components/AppBrand'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../store/auth'

export default function ResetPassword({ initial = false }: { initial?: boolean }) {
  const session = useAuthStore((state) => state.session)
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.')
      return
    }
    if (password !== confirmation) {
      setError('Les deux mots de passe ne correspondent pas.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      })
      if (updateError) throw updateError
      if (initial) await useAuthStore.getState().refreshProfile()
      else navigate('/', { replace: true })
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Mise à jour du mot de passe impossible.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (!session) {
    return (
      <div className="ui-auth-screen">
        <div className="ui-auth-card">
          <div className="mb-7 border-b border-gray-200 pb-5"><AppBrand /></div>
        <h1 className="text-xl font-bold text-brand-black">
            Lien invalide ou expiré
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Ce lien de réinitialisation n&apos;est plus valide. Demandez un
            nouveau lien depuis la page de connexion.
          </p>
          <Link
            to="/forgot-password"
            className="mt-6 block rounded bg-brand-red p-3 text-center font-semibold text-white hover:opacity-90"
          >
            Demander un nouveau lien
          </Link>
          <Link
            to="/login"
            className="mt-3 block text-center text-sm font-medium text-brand-red hover:underline"
          >
            Retour à la connexion
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="ui-auth-screen">
      <form
        onSubmit={handleSubmit}
        className="ui-auth-card"
      >
        <div className="mb-7 border-b border-gray-200 pb-5"><AppBrand /></div>
        <h1 className="mb-2 text-2xl font-bold tracking-tight text-brand-black">
          {initial ? 'Changer le mot de passe temporaire' : 'Nouveau mot de passe'}
        </h1>
        <p className="mb-6 text-sm text-gray-600">
          Choisissez un mot de passe d&apos;au moins 8 caractères.
        </p>

        <label
          htmlFor="new-password"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Mot de passe
        </label>
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mb-4 w-full rounded-lg border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
        />

        <label
          htmlFor="confirm-password"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Confirmer le mot de passe
        </label>
        <input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          required
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
        />

        {error && <p className="mt-4 text-sm text-brand-red">{error}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="mt-6 w-full rounded bg-brand-red p-3 font-semibold text-white disabled:opacity-60"
        >
          {submitting ? 'Enregistrement…' : 'Enregistrer le mot de passe'}
        </button>
      </form>
    </div>
  )
}
