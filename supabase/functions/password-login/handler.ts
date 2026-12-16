import { createClient } from 'npm:@supabase/supabase-js@2'
import { json, preflight } from '../_shared/http.ts'
import { createServiceClient } from '../_shared/security.ts'

const invalidCredentials = { code: 'invalid_credentials' }
const loginUnavailable = { code: 'login_unavailable' }

function reply(body: unknown, status = 200): Response {
  const response = json(body, status)
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function rateLimited(retryAfter: number): Response {
  const response = reply({ code: 'login_rate_limit', retryAfter }, 429)
  if (retryAfter > 0) response.headers.set('Retry-After', String(retryAfter))
  return response
}

export async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') return reply({ code: 'method_not_allowed' }, 405)

  const body = await req.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = body?.password
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(email) ||
      typeof password !== 'string' || password.length === 0 || password.length > 1024) {
    return reply(invalidCredentials, 400)
  }

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!url || !anonKey) return reply(loginUnavailable, 503)

    const admin = createServiceClient()
    const auth = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10000) }) },
    }).auth
    const { data: reservation, error: reservationError } = await admin.rpc('begin_password_login', { login_email: email })
    if (reservationError) return reply(loginUnavailable, 503)
    if (typeof reservation?.retry_after === 'number') return rateLimited(reservation.retry_after)
    if (typeof reservation?.attempt_id !== 'string') return reply(loginUnavailable, 503)

    const verification = await auth.signInWithPassword({ email, password }).catch(() => null)
    const session = verification?.data.session
    const code = verification?.error?.code
    const outcome = session || code === 'email_not_confirmed'
      ? 'success'
      : code === 'invalid_credentials' ? 'invalid' : 'unavailable'

    const { data: retryAfter, error: finishError } = await admin.rpc('finish_password_login', {
      login_email: email,
      login_attempt_id: reservation.attempt_id,
      login_outcome: outcome,
    })
    if (finishError || typeof retryAfter !== 'number') return reply(loginUnavailable, 503)
    if (retryAfter > 0 || verification?.error?.status === 429) return rateLimited(retryAfter)
    if (code === 'email_not_confirmed') return reply({ code }, 400)
    if (session) {
      return reply({ access_token: session.access_token, refresh_token: session.refresh_token })
    }
    if (outcome === 'invalid' || code === 'user_banned') return reply(invalidCredentials, 400)
    return reply(loginUnavailable, 503)
  } catch {
    // Ne jamais journaliser les identifiants ni les réponses du fournisseur Auth.
    return reply(loginUnavailable, 503)
  }
}
