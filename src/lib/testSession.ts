import type { Session } from '@supabase/supabase-js'

/**
 * Session de test locale : activée uniquement en développement et seulement
 * tant qu'aucune clé Supabase n'est renseignée dans .env.local. Dès que les
 * vraies clés arrivent, l'authentification réelle reprend la main.
 */
export const isTestSessionEnabled =
  import.meta.env.DEV &&
  !import.meta.env.VITE_SUPABASE_URL &&
  !import.meta.env.VITE_SUPABASE_ANON_KEY

export const TEST_USER_EMAIL = 'test@factura-gcfi-telecom.local'
export const TEST_PASSWORD = 'test1234'

// La session de test survit à un rechargement, comme une vraie session Supabase.
const TEST_SESSION_KEY = 'factura-gcfi-telecom:test-session'

export function hasStoredTestSession(): boolean {
  try {
    return sessionStorage.getItem(TEST_SESSION_KEY) === '1'
  } catch {
    return false
  }
}

export function storeTestSession(): void {
  try {
    sessionStorage.setItem(TEST_SESSION_KEY, '1')
  } catch {
    // sessionStorage indisponible : la session restera en mémoire.
  }
}

export function clearStoredTestSession(): void {
  try {
    sessionStorage.removeItem(TEST_SESSION_KEY)
  } catch {
    // Rien à nettoyer si le stockage est indisponible.
  }
}

export function createTestSession(): Session {
  const now = new Date()
  const iso = now.toISOString()

  return {
    access_token: 'test-access-token',
    refresh_token: 'test-refresh-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(now.getTime() / 1000) + 3600,
    user: {
      id: 'test-user',
      aud: 'authenticated',
      role: 'authenticated',
      email: TEST_USER_EMAIL,
      email_confirmed_at: iso,
      confirmed_at: iso,
      last_sign_in_at: iso,
      phone: '',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { full_name: 'Utilisateur de test' },
      identities: [],
      created_at: iso,
      updated_at: iso,
      is_anonymous: false,
    },
  } as Session
}
