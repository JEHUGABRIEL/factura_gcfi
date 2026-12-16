import type { Factor } from '@supabase/supabase-js'

export const MFA_CODE_LENGTH = 6

export function sessionHasVerifiedMfa(accessToken: string | undefined): boolean {
  if (!accessToken) return false
  try {
    const payload = accessToken.split('.')[1]
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return claims.aal === 'aal2'
  } catch {
    return false
  }
}

export function isMfaChallengeRequired(
  currentLevel: string | null | undefined,
  nextLevel: string | null | undefined,
): boolean {
  return nextLevel === 'aal2' && currentLevel !== 'aal2'
}

export function verifiedTotpFactors(
  factors: readonly Factor[] | null | undefined,
): Factor[] {
  return (factors ?? []).filter(
    (factor) => factor.factor_type === 'totp' && factor.status === 'verified',
  )
}

export function normalizeTotpCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, MFA_CODE_LENGTH)
}

export function mfaErrorMessage(error: unknown): string {
  const message =
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
      ? error.message.toLowerCase()
      : ''

  if (
    message.includes('invalid') ||
    message.includes('code') ||
    message.includes('totp')
  ) {
    return "Code incorrect. Saisissez le code affiché par votre application d'authentification."
  }
  if (message.includes('rate limit') || message.includes('too many')) {
    return 'Trop de tentatives. Patientez une minute avant de réessayer.'
  }

  return 'Vérification impossible. Réessayez.'
}
