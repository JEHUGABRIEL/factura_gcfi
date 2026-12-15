import { Link } from 'react-router-dom'
import { useConfirmation } from '../hooks/useConfirmation'
import PageTitle from '../components/PageTitle'
import { ShieldCheck as TitleIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { isAuthApiError } from '@supabase/supabase-js'
import type { Factor } from '@supabase/supabase-js'
import { formatDate } from '../lib/format'
import {
  mfaErrorMessage,
  MFA_CODE_LENGTH,
  normalizeTotpCode,
} from '../lib/mfa'
import { supabase } from '../lib/supabase'
import { showToast } from '../lib/toast'
import { useAuthStore } from '../store/auth'

type Enrollment = {
  factorId: string
  qrCode: string
  secret: string
  uri: string
}

async function loadTotpFactors(): Promise<Factor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) throw error
  return (data?.all ?? []).filter((factor) => factor.factor_type === 'totp')
}

function setupErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return 'Opération de sécurité impossible. Réessayez.'
}

export default function Security() {
  const { confirm, confirmationModal } = useConfirmation()
  const userProfile = useAuthStore((state) => state.userProfile)

  const [factors, setFactors] = useState<Factor[]>([])
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [code, setCode] = useState('')
  const [verificationError, setVerificationError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const activeFactors = factors.filter((factor) => factor.status === 'verified')
  const pendingFactor = activeFactors.length === 0
    ? factors.filter(factor => factor.status === 'unverified')
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
    : undefined
  const enrollmentId = enrollment?.factorId ?? pendingFactor?.id

  async function refreshFactors() {
    const next = await loadTotpFactors()
    setFactors(next)
  }

  useEffect(() => {
    let cancelled = false

    loadTotpFactors()
      .then((next) => {
        if (cancelled) return
        setFactors(next)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        showToast({ type: 'error', message: setupErrorMessage(err) })
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function startEnrollment() {
    setBusy(true)
    setNotice(null)
    setVerificationError(null)

    try {
      const pending = factors.filter((factor) => factor.status === 'unverified')
      for (const factor of pending) {
        await supabase.auth.mfa
          .unenroll({ factorId: factor.id })
          .catch(() => undefined)
      }

      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Factura GCFI-Telecom ${new Date().toISOString().slice(0, 10)}`,
      })
      if (enrollError) throw enrollError

      setEnrollment({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        uri: data.totp.uri,
      })
      await refreshFactors()
    } catch (err) {
      showToast({ type: 'error', message: setupErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  async function verifyEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!enrollmentId) return
    if (code.length !== MFA_CODE_LENGTH) {
      showToast({ type: 'error', message: 'Saisissez le code à six chiffres.' })
      return
    }

    setBusy(true)
    setNotice(null)
    setVerificationError(null)

    try {
      const { error: verifyError } =
        await supabase.auth.mfa.challengeAndVerify({
          factorId: enrollmentId,
          code,
        })
      if (verifyError) throw verifyError

      setEnrollment(null)
      setCode('')
      setNotice(
        'La double authentification est activée. Le prochain login demandera un code.',
      )
      await refreshFactors()
    } catch (err) {
      setVerificationError(
        isAuthApiError(err) && err.code === 'mfa_verification_failed'
          ? 'Code incorrect. Dans Google Authenticator, sélectionnez l’entrée ajoutée avec la clé de cette configuration et vérifiez qu’elle est basée sur l’heure. Saisissez les six chiffres dès qu’ils changent.'
          : mfaErrorMessage(err),
      )
      setCode('')
    } finally {
      setBusy(false)
    }
  }

  async function cancelEnrollment() {
    if (!enrollmentId) return

    setBusy(true)

    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: enrollmentId })
      if (error) throw error
      setEnrollment(null)
      setCode('')
      setVerificationError(null)
      await refreshFactors()
    } catch (err) {
      showToast({ type: 'error', message: setupErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  async function disableFactor(factor: Factor) {
    if (
      !await confirm({
      title: "Désactiver la double authentification",
      message: 'Désactiver la double authentification ? Votre compte sera moins protégé.',
      confirmLabel: "Désactiver",
      variant: "warning",
    })
    ) {
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({
        factorId: factor.id,
      })
      if (unenrollError) throw unenrollError

      setNotice('La double authentification est désactivée.')
      await refreshFactors()
    } catch (err) {
      showToast({ type: 'error', message: setupErrorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-3">
        <PageTitle icon={TitleIcon}>Sécurité</PageTitle>
        <p className="mt-1 text-sm text-gray-500">
          Protégez votre compte avec une application d&apos;authentification.
        </p>
      </div>

      <section className="ui-card p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-brand-black">
              Double authentification (TOTP)
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Un code à six chiffres sera demandé après votre mot de passe.
            </p>
          </div>
          <span
            className={`rounded px-2 py-1 text-xs font-semibold ${
              activeFactors.length > 0
                ? 'bg-green-100 text-green-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {activeFactors.length > 0 ? 'Activée' : 'Désactivée'}
          </span>
        </div>

        {userProfile &&
          (userProfile.role === 'admin' ||
            userProfile.role === 'superadmin') &&
          activeFactors.length === 0 &&
          !enrollment && (
            <p className="mt-4 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Recommandée pour les comptes administrateur et superadmin.
            </p>
          )}

        {loading && <p className="mt-6 text-sm text-gray-500">Chargement…</p>}

        {!loading && activeFactors.length > 0 && (
          <ul className="mt-6 divide-y divide-gray-200 rounded border border-gray-200">
            {activeFactors.map((factor) => (
              <li
                key={factor.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-brand-black">
                    {factor.friendly_name || 'Application d’authentification'}
                  </p>
                  <p className="text-xs text-gray-500">
                    Activée le {formatDate(factor.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void disableFactor(factor)}
                  disabled={busy}
                  className="rounded border border-brand-red px-3 py-1.5 text-sm font-semibold text-brand-red hover:bg-red-50 disabled:opacity-60"
                >
                  Désactiver
                </button>
              </li>
            ))}
          </ul>
        )}

        {!loading && activeFactors.length === 0 && !enrollmentId && (
          <button
            type="button"
            onClick={() => void startEnrollment()}
            disabled={busy}
            className="mt-6 rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Activation…' : 'Activer la double authentification'}
          </button>
        )}

        {enrollmentId && (
          <div className="mfa-enrollment mt-6 rounded-xl border border-stone-200 p-3 sm:p-4">
            <p className="text-sm font-semibold text-brand-black">
              {enrollment
                ? 'Scannez ce QR code avec votre application d’authentification.'
                : 'Configuration en attente. Saisissez le code de l’entrée Factura déjà ajoutée.'}
            </p>
            <div className="mfa-enrollment-layout mt-4 grid min-w-0 items-start gap-5">
              {enrollment && <img
                src={enrollment.qrCode}
                width={192}
                height={192}
                alt="QR code de configuration TOTP"
                className="mx-auto h-auto max-w-full rounded-lg border border-stone-200 bg-white p-2"
              />}
              <div className="min-w-0">
                {enrollment && <>
                <p className="text-sm font-semibold text-brand-black">Configurer sans scanner</p>
                <p className="mt-1 text-sm text-gray-600">
                  Dans Google Authenticator, appuyez sur <strong>+</strong>, choisissez
                  <strong> Saisir une clé de configuration</strong> et sélectionnez le type
                  <strong> Basée sur l’heure</strong>. Recopiez les groupes ci-dessous sans espaces.
                </p>
                <code className="mt-2 block rounded-lg bg-stone-100 px-3 py-2 text-sm font-semibold leading-relaxed tracking-wider text-brand-black sm:text-base">
                  {enrollment.secret.match(/.{1,4}/g)?.join(' ')}
                </code>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(enrollment.secret)
                        showToast({ type: 'success', message: 'Clé copiée. Collez-la dans votre application d’authentification.' })
                      } catch {
                        showToast({ type: 'error', message: 'Copie indisponible. Sélectionnez la clé pour la copier.' })
                      }
                    }}>
                    Copier la clé
                  </button>
                  {enrollment.uri?.startsWith('otpauth://totp/') && (
                    <a href={enrollment.uri} className="inline-flex min-h-11 items-center rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-stone-50">
                      Ouvrir dans l’application d’authentification
                    </a>
                  )}
                </div>
                </>}

                <form onSubmit={verifyEnrollment} className="mt-4 border-t border-stone-200 pt-4">
                  <label
                    htmlFor="enrollment-code"
                    className="mb-1 block text-sm font-medium text-brand-black"
                  >
                    Code à six chiffres
                  </label>
                  <p id="enrollment-code-hint" className="mb-2 text-sm text-gray-600">
                    Saisissez les six chiffres affichés sur le téléphone pour cette nouvelle entrée.
                  </p>
                  <input
                    id="enrollment-code"
                    aria-describedby="enrollment-code-hint"
                    aria-invalid={Boolean(verificationError)}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => {
                      setCode(normalizeTotpCode(event.target.value))
                      setVerificationError(null)
                    }}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-center text-lg tracking-[0.3em] text-brand-black outline-none focus:border-brand-red sm:max-w-48"
                  />
                  {verificationError && (
                    <p role="alert" className="mt-2 text-sm text-brand-red">{verificationError}</p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="submit"
                      disabled={busy || code.length !== MFA_CODE_LENGTH}
                      className="min-h-11 flex-1 rounded-lg bg-brand-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 sm:flex-none"
                    >
                      {busy ? 'Vérification…' : 'Vérifier et activer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void cancelEnrollment()}
                      disabled={busy}
                      className="min-h-11 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-brand-black hover:bg-gray-100 disabled:opacity-60"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {notice && (
          <p
            role="status"
            className="mt-4 rounded border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800"
          >
            {notice}
          </p>
        )}

      </section>
      <Link to="/security/backups" className="mt-4 inline-flex rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-stone-50">
        Sauvegardes
      </Link>
      {confirmationModal}
    </div>
  )
}
