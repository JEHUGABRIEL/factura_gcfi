import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/auth'

export default function Login() {
  const signIn = useAuthStore((state) => state.signIn)
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await signIn(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Connexion impossible. Vérifiez vos identifiants.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-brand-gray p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg bg-brand-white p-8 shadow-md"
      >
        <h1 className="mb-8 text-center text-2xl font-bold tracking-wide text-brand-black">
          FACTURA GCFI-TELECOM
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
          onChange={(event) => setEmail(event.target.value)}
          className="mb-4 w-full rounded border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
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
          className="w-full rounded border border-gray-300 px-3 py-2 text-brand-black outline-none focus:border-brand-red"
        />

        {error && <p className="mt-4 text-sm text-brand-red">{error}</p>}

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
