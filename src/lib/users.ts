import type { ManagedUser, UserRole } from './roles.ts'
import { supabase } from './supabase'
import { profileRowToManagedUser } from './userProfiles.ts'
import type { ProfileRow } from './userProfiles.ts'

export type CreateUserInput = {
  email: string
  fullName: string
  role: UserRole
}

export type CreatedUserCredentials = {
  email: string
  temporaryPassword: string
}

async function functionErrorMessage(error: unknown): Promise<string> {
  if (typeof error === 'object' && error !== null && 'context' in error) {
    const context = (error as { context?: unknown }).context

    if (context instanceof Response) {
      try {
        const payload = (await context.clone().json()) as { error?: unknown }
        if (typeof payload.error === 'string' && payload.error) {
          return payload.error
        }
      } catch {
        // Corps non JSON : on tente le texte brut ci-dessous.
      }

      try {
        const text = await context.clone().text()
        if (text.trim()) return text.trim()
      } catch {
        // On garde le message générique.
      }
    }
  }

  if (error instanceof Error && error.message) return error.message
  return 'Opération impossible. Réessayez.'
}

async function invokeFunction<T>(
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body })

  if (error) throw new Error(await functionErrorMessage(error))
  if (!data) throw new Error('Réponse vide de la fonction Supabase.')

  if (typeof data === 'object' && 'error' in data) {
    const message = (data as { error?: unknown }).error
    if (typeof message === 'string' && message) throw new Error(message)
  }

  return data
}

export async function fetchManagedUsers(): Promise<ManagedUser[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, disabled, created_at')
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)

  return ((data ?? []) as ProfileRow[]).map(profileRowToManagedUser)
}

export async function createManagedUser(
  input: CreateUserInput,
): Promise<CreatedUserCredentials> {
  return invokeFunction<CreatedUserCredentials>('create-user', input)
}

export async function updateManagedUserRole(
  userId: string,
  role: UserRole,
): Promise<void> {
  await invokeFunction<{ ok: boolean }>('manage-user', {
    action: 'set_role',
    userId,
    role,
  })
}

export async function setManagedUserDisabled(
  userId: string,
  disabled: boolean,
): Promise<void> {
  await invokeFunction<{ ok: boolean }>('manage-user', {
    action: 'set_disabled',
    userId,
    disabled,
  })
}

export function resetManagedUserPassword(userId: string): Promise<CreatedUserCredentials> {
  return invokeFunction<CreatedUserCredentials>('manage-user', { action: 'reset_password', userId })
}

export async function sendPasswordReset(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/reset-password`
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo,
  })

  if (error) throw new Error(error.message)
}
