import AppBrand from '../components/AppBrand'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { passwordResetErrorMessage } from '../lib/authSecurity'
import { supabase } from '../lib/supabase'
import { isValidEmail } from '../lib/userProfiles'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!isValidEmail(email)) {
      setError('Saisissez une adresse email valide.')
      return
    }

    setSubmitting(true)
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: `${window.location.origin}/reset-password` },
      )
      if (resetError) throw resetError
      setSent(true)
    } catch (err) {
      setError(passwordResetErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="ui-auth-screen">
      <div className="ui-auth-card">
        <div className="mb-7 border-b border-gray-200 pb-5"><AppBrand /></div>
        <h1 className="mb-2 text-2xl font-bold tracking-tight text-brand-black">
          Mot de passe oublié
        </h1>

        {sent ? (
          <>
            <p className="mt-2 text-sm text-gray-600">
              Si un compte existe pour {email.trim()}, un email de
              réinitialisation vient d&apos;être envoyé. Le lien expire après
              une heure.
            </p>
            <p className="mt-4 text-sm text-gray-600">
              Pensez à vérifier les courriers indésirables.
            </p>
          </>
        ) : (
          <>
            <p className="mb-6 text-sm text-gray-600">
              Saisissez votre adresse email pour recevoir un lien de
              réinitialisation.
            </p>

            <form onSubmit={handleSubmit}>
              <label
                htmlFor="forgot-email"
                className="mb-1 block text-sm font-medium text-brand-black"
              >
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
              />

              {error && (
                <p role="alert" className="mt-4 text-sm text-brand-red">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-6 w-full rounded bg-brand-red p-3 font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Envoi…' : 'Envoyer le lien'}
              </button>
            </form>
          </>
        )}

        <Link
          to="/login"
          className="mt-6 block text-center text-sm font-medium text-brand-red hover:underline"
        >
          Retour à la connexion
        </Link>
      </div>
    </div>
  )
}
