import { create } from 'zustand'
import { FunctionsHttpError } from '@supabase/supabase-js'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import {
  EMAIL_NOT_CONFIRMED_MESSAGE,
  isEmailConfirmed,
  isEmailNotConfirmedError,
} from '../lib/authSecurity'
import { FALLBACK_ROLE, parseRole } from '../lib/roles'
import type { UserProfile, UserRole } from '../lib/roles'
import {
  clearStoredTestSession,
  createTestSession,
  hasStoredTestSession,
  isTestSessionEnabled,
  storeTestSession,
  TEST_PASSWORD,
  TEST_USER_EMAIL,
} from '../lib/testSession'

export type { UserProfile, UserRole } from '../lib/roles'

const FALLBACK_EMAIL = 'test@factura-gcfi-telecom.local'
const FALLBACK_FULL_NAME = 'Utilisateur de test'

// En mode hors ligne, le marqueur Auth persiste après le changement.
// Chaque réinitialisation reçoit un nouvel identifiant côté serveur.
function needsPasswordOffline(user: User): boolean {
  const resetId = user.app_metadata?.factura_password_reset?.id
  if (!resetId && !user.app_metadata?.requires_initial_password) return false
  try {
    return localStorage.getItem(`factura:mot-de-passe-valide:${user.id}`) !== (resetId ?? 'initial')
  } catch {
    return true
  }
}

function profileFromUser(user: User): UserProfile {
  const fullName =
    (user.user_metadata?.full_name as string | undefined) ||
    user.email?.split('@')[0] ||
    FALLBACK_FULL_NAME

  return {
    id: user.id,
    email: user.email ?? FALLBACK_EMAIL,
    fullName,
    role: FALLBACK_ROLE,
    disabled: false,
    mustChangePassword: needsPasswordOffline(user),
  }
}

function profileFromRow(row: ProfileRow | null, user: User): UserProfile {
  if (!row) return profileFromUser(user)

  const resetId = user.app_metadata?.factura_password_reset?.id
  if (resetId || user.app_metadata?.requires_initial_password) {
    const key = `factura:mot-de-passe-valide:${user.id}`
    try {
      if (row.must_change_password === false && !row.disabled) {
        localStorage.setItem(key, resetId ?? 'initial')
      } else {
        localStorage.removeItem(key)
      }
    } catch {
      // Le profil vérifié en ligne reste prioritaire.
    }
  }

  return {
    id: row.id ?? user.id,
    email: row.email ?? user.email ?? FALLBACK_EMAIL,
    fullName:
      row.full_name ||
      user.user_metadata?.full_name ||
      user.email?.split('@')[0] ||
      FALLBACK_FULL_NAME,
    role: parseRole(row.role),
    disabled: row.disabled === true,
    mustChangePassword: row.must_change_password === true,
  }
}

type ProfileRow = {
  id?: string
  email?: string | null
  full_name?: string | null
  role?: string | null
  disabled?: boolean | null
  must_change_password?: boolean | null
}

/**
 * Lit le profil de `user` dans `public.profiles`. Retourne null si la table ou
 * les politiques RLS ne sont pas disponibles : l'app doit rester utilisable,
 * avec un rôle par défaut conservateur. Jamais de doublon : on ne crée pas de
 * ligne ici, c'est le trigger `on_auth_user_created` qui le fait à l'inscription.
 */
async function fetchUserProfile(user: User): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, disabled, must_change_password')
    .eq('id', user.id)
    .maybeSingle()

  if (!error && data) return data as ProfileRow

  // Inscription récente : le trigger n'a pas encore commité la ligne.
  await new Promise((resolve) => setTimeout(resolve, 400))
  const retry = await supabase
    .from('profiles')
    .select('id, email, full_name, role, disabled, must_change_password')
    .eq('id', user.id)
    .maybeSingle()

  // Une session révoquée reçoit une réponse valide sans profil visible.
  if (!retry.error) return (retry.data as ProfileRow | null) ?? { disabled: true }

  return null
}

type AuthState = {
  session: Session | null
  userProfile: UserProfile | null
  profileLoading: boolean
  profileUnavailable: boolean
  loading: boolean
  init: () => () => void
  setSession: (session: Session | null) => Promise<void>
  refreshProfile: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  hasRole: (...roles: UserRole[]) => boolean
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  userProfile: null,
  profileLoading: false,
  profileUnavailable: false,
  loading: true,

  init: () => {
    if (isTestSessionEnabled) {
      // Mode test : pas de backend, la session vient de signIn().
      set({
        session: hasStoredTestSession() ? createTestSession() : null,
        userProfile: null,
        profileLoading: false,
        profileUnavailable: false,
        loading: false,
      })
      return () => {}
    }

    set({ loading: true })

    // INITIAL_SESSION restaure la session. Un second chargement pourrait
    // écraser une session plus récente après une connexion ou un défi MFA.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      void useAuthStore.getState().setSession(session)
    })

    // Permet à l'appelant (useEffect) de se désabonner au démontage.
    return () => data.subscription.unsubscribe()
  },

  setSession: async (session) => {
    if (!session || !isEmailConfirmed(session.user)) {
      if (session) {
        await supabase.auth.signOut().catch(() => undefined)
      }
      set({
        session: null,
        userProfile: null,
        profileLoading: false,
        profileUnavailable: false,
        loading: false,
      })
      return
    }

    set({ session, loading: false, profileLoading: true })

    try {
      const row = await fetchUserProfile(session.user)
      if (useAuthStore.getState().session !== session) return
      const profile = profileFromRow(row, session.user)

      if (profile.disabled) {
        try {
          await supabase.auth.signOut({ scope: 'local' })
        } catch {
          // Le compte doit rester inaccessible même si le réseau échoue.
        }
        set({
          session: null,
          userProfile: null,
          profileLoading: false,
          profileUnavailable: false,
          loading: false,
        })
        return
      }

      set({ userProfile: profile, profileLoading: false, profileUnavailable: row === null })
    } catch {
      if (useAuthStore.getState().session !== session) return
      set({
        userProfile: profileFromRow(null, session.user),
        profileLoading: false,
        profileUnavailable: true,
      })
    }
  },

  refreshProfile: async () => {
    if (isTestSessionEnabled) return

    const { session } = useAuthStore.getState()
    if (!session) return
    await useAuthStore.getState().setSession(session)
  },

  signIn: async (email, password) => {
    if (isTestSessionEnabled) {
      const isValid =
        email.trim().toLowerCase() === TEST_USER_EMAIL &&
        password === TEST_PASSWORD

      if (!isValid) {
        throw new Error(
          `Identifiants de test invalides. Utilisez ${TEST_USER_EMAIL} / ${TEST_PASSWORD}.`,
        )
      }

      storeTestSession()
      set({ session: createTestSession(), loading: false })
      return
    }

    const { data: credentials, error: loginError } = await supabase.functions.invoke<{
      access_token: string
      refresh_token: string
    }>('password-login', {
      body: { email, password },
    })
    if (loginError instanceof FunctionsHttpError) {
      const response: Response = loginError.context
      const details = await response.json().catch(() => null)
      if (isEmailNotConfirmedError(details)) throw new Error(EMAIL_NOT_CONFIRMED_MESSAGE)
      throw Object.assign(new Error('Connexion refusée.'), {
        status: response.status,
        code: details?.code,
        retryAfter: details?.retryAfter,
      })
    }
    if (loginError || !credentials?.access_token || !credentials?.refresh_token) {
      throw Object.assign(new Error('Connexion temporairement indisponible.'), { code: 'login_unavailable' })
    }

    const { data, error } = await supabase.auth.setSession(credentials)
    if (error) {
      if (isEmailNotConfirmedError(error)) {
        throw new Error(EMAIL_NOT_CONFIRMED_MESSAGE)
      }
      throw error
    }
    if (!isEmailConfirmed(data.user)) {
      await supabase.auth.signOut().catch(() => undefined)
      throw new Error(EMAIL_NOT_CONFIRMED_MESSAGE)
    }
  },

  signOut: async () => {
    if (isTestSessionEnabled) {
      clearStoredTestSession()
      set({ session: null, userProfile: null })
      return
    }
    await supabase.auth.signOut()
    set({ session: null, userProfile: null, profileLoading: false, profileUnavailable: false })
  },

  hasRole: (...roles: UserRole[]): boolean => {
    const { userProfile } = useAuthStore.getState()
    return (
      userProfile !== null &&
      !userProfile.disabled &&
      roles.includes(userProfile.role)
    )
  },
}))
