import AppBrand from '../components/AppBrand'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Factor } from '@supabase/supabase-js'
import { useLocation, useNavigate } from 'react-router-dom'
import { authDestination } from '../lib/authDestination'
import {
  isMfaChallengeRequired,
  mfaErrorMessage,
  MFA_CODE_LENGTH,
  normalizeTotpCode,
  verifiedTotpFactors,
} from '../lib/mfa'
import { supabase } from '../lib/supabase'
import { useAuthStore } from '../store/auth'

export default function Mfa() {
  const session = useAuthStore((state) => state.session)
  const signOut = useAuthStore((state) => state.signOut)
  const navigate = useNavigate()
  const destination = authDestination(useLocation().state)

  const [factor, setFactor] = useState<Factor | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!session) return

    let cancelled = false

    async function loadFactor() {
      const { data, error: levelError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel()

      if (cancelled) return

      if (levelError || !data) {
        setError('Impossible de vérifier votre session. Rechargez cette page pour réessayer.')
        setLoading(false)
        return
      }
      if (!isMfaChallengeRequired(data.currentLevel, data.nextLevel)) {
        navigate(destination, { replace: true })
        return
      }

      const { data: factors, error: factorsError } =
        await supabase.auth.mfa.listFactors()

      if (cancelled) return

      const verified = verifiedTotpFactors(factors?.all)
      if (factorsError || verified.length === 0) {
        setError(
          'Aucun facteur TOTP vérifié. Connectez-vous à nouveau ou contactez un administrateur.',
        )
        setLoading(false)
        return
      }

      setFactor(verified[0])
      setLoading(false)
    }

    void loadFactor()

    return () => {
      cancelled = true
    }
  }, [session, navigate, destination])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!factor || code.length !== MFA_CODE_LENGTH) {
      setError('Saisissez le code à six chiffres.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const { error: verifyError } =
        await supabase.auth.mfa.challengeAndVerify({
          factorId: factor.id,
          code,
        })
      if (verifyError) throw verifyError
      navigate(destination, { replace: true })
    } catch (err) {
      setError(mfaErrorMessage(err))
      setCode('')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="ui-auth-screen">
      <div className="ui-auth-card">
        <div className="mb-7 border-b border-gray-200 pb-5"><AppBrand /></div>
        <h1 className="mb-2 text-2xl font-bold tracking-tight text-brand-black">
          Vérification en deux étapes
        </h1>
        <p className="mb-6 text-sm text-gray-600">
          Saisissez le code à six chiffres de votre application
          d&apos;authentification
          {session?.user.email ? (
            <>
              {' '}
              pour <strong>{session.user.email}</strong>
            </>
          ) : null}
          .
        </p>

        {loading ? (
          <p className="text-sm text-gray-500">Chargement…</p>
        ) : factor ? (
          <form onSubmit={handleSubmit}>
            <label
              htmlFor="totp-code"
              className="mb-1 block text-sm font-medium text-brand-black"
            >
              Code de vérification
            </label>
            <input
              id="totp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={MFA_CODE_LENGTH}
              value={code}
              onChange={(event) => setCode(normalizeTotpCode(event.target.value))}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-center text-xl tracking-[0.4em] text-brand-black outline-none focus:border-brand-red"
            />

            <button
              type="submit"
              disabled={submitting || code.length !== MFA_CODE_LENGTH}
              className="mt-6 w-full rounded bg-brand-red p-3 font-semibold text-white disabled:opacity-60"
            >
              {submitting ? 'Vérification…' : 'Vérifier'}
            </button>
          </form>
        ) : null}

        {error && (
          <p role="alert" className="mt-4 text-sm text-brand-red">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="mt-4 w-full text-center text-sm font-medium text-brand-red hover:underline"
        >
          Se déconnecter
        </button>
      </div>
    </div>
  )
}
