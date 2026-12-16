export const EMAIL_NOT_CONFIRMED_MESSAGE =
  "Confirmez votre adresse email avant de vous connecter. Vérifiez votre boîte de réception, puis réessayez."

type EmailConfirmationUser = {
  email_confirmed_at?: string | null
}

type AuthErrorLike = {
  code?: string | null
  message?: string | null
  status?: number
  retryAfter?: number
}

function authErrorLike(error: unknown): AuthErrorLike {
  if (typeof error !== 'object' || error === null) return {}

  const code =
    'code' in error && typeof error.code === 'string' ? error.code : null
  const message =
    'message' in error && typeof error.message === 'string'
      ? error.message
      : null

  const status = 'status' in error && typeof error.status === 'number' ? error.status : undefined
  const retryAfter = 'retryAfter' in error && typeof error.retryAfter === 'number' ? error.retryAfter : undefined
  return { code, message, status, retryAfter }
}

export function isEmailConfirmed(
  user: EmailConfirmationUser | null | undefined,
): boolean {
  return Boolean(user?.email_confirmed_at)
}

export function isEmailNotConfirmedError(
  error: AuthErrorLike | null | undefined,
): boolean {
  const code = error?.code?.toLowerCase() ?? ''
  const message = error?.message?.toLowerCase() ?? ''

  return (
    code === 'email_not_confirmed' ||
    message.includes('email not confirmed') ||
    message.includes('email_not_confirmed')
  )
}

export function isAuthRateLimitError(
  error: AuthErrorLike | null | undefined,
): boolean {
  const code = error?.code?.toLowerCase() ?? ''
  const message = error?.message?.toLowerCase() ?? ''

  return (
    error?.status === 429 ||
    code.includes('rate_limit') ||
    message.includes('rate limit') ||
    message.includes('too many')
  )
}

export const AUTH_RATE_LIMIT_MESSAGE =
  'Trop de tentatives. Patientez avant de réessayer.'

export const INVALID_CREDENTIALS_MESSAGE =
  'Connexion impossible. Vérifiez vos identifiants.'

/**
 * Message de connexion en français. L'email non confirmé et la limite de
débit ont chacun leur texte ; tout le reste reste volontairement neutre pour
ne pas révéler si l'adresse existe.
 */
export function signInErrorMessage(error: unknown): string {
  const like = authErrorLike(error)
  if (isEmailNotConfirmedError(like)) return EMAIL_NOT_CONFIRMED_MESSAGE
  if (isAuthRateLimitError(like)) {
    if (like.retryAfter && like.retryAfter > 0 && Number.isFinite(like.retryAfter)) {
      const seconds = Math.ceil(like.retryAfter)
      if (seconds < 60) return `Trop de tentatives. Réessayez dans ${seconds} s.`
      return `Trop de tentatives. Réessayez dans ${Math.ceil(seconds / 60)} min.`
    }
    return AUTH_RATE_LIMIT_MESSAGE
  }
  if (like.code === 'login_unavailable') return 'Connexion temporairement indisponible. Réessayez dans un instant.'
  return INVALID_CREDENTIALS_MESSAGE
}

export function passwordResetErrorMessage(error: unknown): string {
  if (isAuthRateLimitError(authErrorLike(error))) {
    return 'Trop de demandes de réinitialisation. Patientez avant de réessayer.'
  }

  return 'Demande de réinitialisation impossible pour le moment. Réessayez.'
}
