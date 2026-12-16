export const USER_ROLES = ['secretary', 'admin', 'superadmin'] as const

export type UserRole = (typeof USER_ROLES)[number]

export type UserProfile = {
  id: string
  email: string
  fullName: string
  role: UserRole
  disabled: boolean
  mustChangePassword?: boolean
}

export type ManagedUser = UserProfile & {
  createdAt: string
}

export const FALLBACK_ROLE: UserRole = 'secretary'

export const ROLE_LABELS: Record<UserRole, string> = {
  secretary: 'Secrétaire',
  admin: 'Administrateur',
  superadmin: 'Superadmin',
}

export const ROLE_BADGE_CLASS: Record<UserRole, string> = {
  superadmin: 'bg-brand-red text-white',
  admin: 'bg-brand-black text-white',
  secretary: 'bg-gray-200 text-brand-black',
}

export const ROLE_OPTIONS: { value: UserRole; label: string }[] = USER_ROLES.map(
  (value) => ({ value, label: ROLE_LABELS[value] }),
)

export function isUserRole(value: unknown): value is UserRole {
  return (
    typeof value === 'string' &&
    (USER_ROLES as readonly string[]).includes(value)
  )
}

export function parseRole(value: unknown): UserRole {
  return isUserRole(value) ? value : FALLBACK_ROLE
}

export function activeSuperadminCount(
  users: readonly Pick<ManagedUser, 'role' | 'disabled'>[],
): number {
  return users.filter((user) => user.role === 'superadmin' && !user.disabled)
    .length
}

export function canResetUserPassword(actor: UserProfile | null, target: UserProfile): boolean {
  return !!actor && !actor.disabled && !target.disabled && actor.id !== target.id &&
    ((actor.role === 'admin' && target.role === 'secretary') ||
      (actor.role === 'superadmin' && target.role !== 'superadmin'))
}

export function canChangeUserRole(
  actor: UserProfile | null,
  target: UserProfile,
  nextRole: UserRole,
): boolean {
  return !!actor && !actor.disabled && actor.id !== target.id &&
    actor.role === 'superadmin' && target.role !== 'superadmin' && nextRole !== 'superadmin'
}

export function canToggleUserDisabled(
  target: Pick<ManagedUser, 'role' | 'disabled'>,
  nextDisabled: boolean,
  users: readonly Pick<ManagedUser, 'role' | 'disabled'>[],
): boolean {
  if (!nextDisabled || target.disabled) return true
  if (target.role !== 'superadmin') return true
  return activeSuperadminCount(users) > 1
}
