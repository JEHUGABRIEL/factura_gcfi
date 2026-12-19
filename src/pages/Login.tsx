import AppBrand from '../components/AppBrand'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { authDestination } from '../lib/authDestination'
import {
  EMAIL_NOT_CONFIRMED_MESSAGE,
  signInErrorMessage,
} from '../lib/authSecurity'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../store/auth'

export default function Login() {
  const signIn = useAuthStore((state) => state.signIn)
  const navigate = useNavigate()
  const destination = authDestination(useLocation().state)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [emailNotConfirmed, setEmailNotConfirmed] = useState(false)
  const [resending, setResending] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setSubmitting(true)
    try {
      await signIn(email, password)
      navigate(destination, { replace: true })
    } catch (err) {
      // Le store traduit déjà l'email non confirmé : ce message est reconnu
      // tel quel pour proposer le renvoi de l'email de confirmation.
      if (err instanceof Error && err.message === EMAIL_NOT_CONFIRMED_MESSAGE) {
        setEmailNotConfirmed(true)
        setError(EMAIL_NOT_CONFIRMED_MESSAGE)
      } else {
        setEmailNotConfirmed(false)
        setError(signInErrorMessage(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function handleResend() {
    const address = email.trim().toLowerCase()
    if (!address) {
      setError('Saisissez votre adresse email pour recevoir la confirmation.')
      return
    }

    setResending(true)
    setNotice(null)
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: address,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    })
    setResending(false)

    setNotice(
      resendError
        ? signInErrorMessage(resendError)
        : 'Email de confirmation renvoyé. Vérifiez votre boîte de réception.',
    )
  }

  return (
    <div className="ui-auth-screen">
      <form
        onSubmit={handleSubmit}
        className="ui-auth-card"
      >
        <div className="mb-7 border-b border-gray-200 pb-5"><AppBrand /></div>
        <h1 className="mb-5 text-2xl font-bold tracking-tight text-brand-black">
          Connexion
        </h1>

        <label
          htmlFor="email"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value)
            setEmailNotConfirmed(false)
            setError(null)
          }}
          className="mb-4 w-full rounded-lg border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
        />

        <label
          htmlFor="password"
          className="mb-1 block text-sm font-medium text-brand-black"
        >
          Mot de passe
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
        />

        <div className="mt-3 text-right">
          <Link
            to="/forgot-password"
            className="text-sm font-medium text-brand-red hover:underline"
          >
            Mot de passe oublié ?
          </Link>
        </div>

        {error && (
          <p role="alert" className="mt-4 text-sm text-brand-red">
            {error}
          </p>
        )}

        {emailNotConfirmed && (
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={resending}
            className="mt-3 w-full rounded border border-brand-red px-3 py-2 text-sm font-semibold text-brand-red disabled:opacity-60"
          >
            {resending ? 'Envoi…' : "Renvoyer l'email de confirmation"}
          </button>
        )}

        {notice && (
          <p role="status" className="mt-3 text-sm text-brand-black">
            {notice}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="mt-6 w-full rounded bg-brand-red p-3 font-semibold text-white disabled:opacity-60"
        >
          {submitting ? 'Connexion…' : 'Se connecter'}
        </button>
      </form>
    </div>
  )
}
