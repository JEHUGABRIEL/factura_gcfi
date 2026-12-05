import { create } from 'zustand'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import {
  clearStoredTestSession,
  createTestSession,
  hasStoredTestSession,
  isTestSessionEnabled,
  storeTestSession,
  TEST_PASSWORD,
  TEST_USER_EMAIL,
} from '../lib/testSession'

type AuthState = {
  session: Session | null
  loading: boolean
  init: () => () => void
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  loading: true,

  init: () => {
    if (isTestSessionEnabled) {
      // Mode test : pas de backend, la session vient de signIn().
      set({
        session: hasStoredTestSession() ? createTestSession() : null,
        loading: false,
      })
      return () => {}
    }

    set({ loading: true })

    supabase.auth
      .getSession()
      .then(({ data }) => set({ session: data.session, loading: false }))
      .catch(() => set({ loading: false }))

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      set({ session, loading: false })
    })

    // Permet à l'appelant (useEffect) de se désabonner au démontage.
    return () => data.subscription.unsubscribe()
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

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) throw error
  },

  signOut: async () => {
    if (isTestSessionEnabled) {
      clearStoredTestSession()
      set({ session: null })
      return
    }
    await supabase.auth.signOut()
  },
}))
