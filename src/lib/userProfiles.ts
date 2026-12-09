import { parseRole } from './roles.ts'
import type { ManagedUser } from './roles.ts'

export type ProfileRow = {
  id?: string | null
  email?: string | null
  full_name?: string | null
  role?: string | null
  disabled?: boolean | null
  created_at?: string | null
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim())
}

export function profileRowToManagedUser(row: ProfileRow): ManagedUser {
  const email = row.email?.trim() ?? ''

  return {
    id: row.id ?? '',
    email,
    fullName: row.full_name?.trim() || email.split('@')[0] || 'Utilisateur',
    role: parseRole(row.role),
    disabled: row.disabled === true,
    createdAt: row.created_at ?? '',
  }
}
