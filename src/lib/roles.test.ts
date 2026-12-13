import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activeSuperadminCount,
  canChangeUserRole,
  canResetUserPassword,
  canToggleUserDisabled,
  parseRole,
} from './roles.ts'
import type { ManagedUser, UserRole } from './roles.ts'

function user(
  id: string,
  role: UserRole,
  disabled = false,
): ManagedUser {
  return {
    id,
    email: `${id}@example.cf`,
    fullName: id,
    role,
    disabled,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

test('parseRole : seules les trois valeurs connues sont acceptées', () => {
  assert.equal(parseRole('secretary'), 'secretary')
  assert.equal(parseRole('admin'), 'admin')
  assert.equal(parseRole('superadmin'), 'superadmin')
  assert.equal(parseRole('disabled'), 'secretary')
  assert.equal(parseRole(null), 'secretary')
  assert.equal(parseRole(42), 'secretary')
})

test('activeSuperadminCount : ignore les autres rôles et les désactivés', () => {
  const users = [
    user('s1', 'superadmin'),
    user('s2', 'superadmin', true),
    user('a', 'admin'),
    user('u', 'secretary'),
  ]

  assert.equal(activeSuperadminCount(users), 1)
  assert.equal(activeSuperadminCount([]), 0)
})

test('les modifications de rôle exigent une différence stricte de privilèges', () => {
  const superadmin = user('s1', 'superadmin')
  const admin = user('a1', 'admin')
  const secretary = user('u1', 'secretary')
  assert.equal(canChangeUserRole(superadmin, secretary, 'admin'), true)
  assert.equal(canChangeUserRole(superadmin, admin, 'secretary'), true)
  assert.equal(canChangeUserRole(superadmin, superadmin, 'admin'), false)
  assert.equal(canChangeUserRole(superadmin, user('s2', 'superadmin'), 'admin'), false)
  assert.equal(canChangeUserRole(superadmin, admin, 'superadmin'), false)
  assert.equal(canChangeUserRole(admin, secretary, 'admin'), false)
})

test('la réinitialisation respecte la hiérarchie et le statut du compte', () => {
  const superadmin = user('s1', 'superadmin')
  const admin = user('a1', 'admin')
  const secretary = user('u1', 'secretary')
  assert.equal(canResetUserPassword(admin, secretary), true)
  assert.equal(canResetUserPassword(superadmin, admin), true)
  assert.equal(canResetUserPassword(superadmin, secretary), true)
  assert.equal(canResetUserPassword(admin, admin), false)
  assert.equal(canResetUserPassword(admin, user('a2', 'admin')), false)
  assert.equal(canResetUserPassword(superadmin, user('s2', 'superadmin')), false)
  assert.equal(canResetUserPassword(secretary, admin), false)
  assert.equal(canResetUserPassword(admin, user('u2', 'secretary', true)), false)
})

test('canToggleUserDisabled : refuse de désactiver le dernier superadmin actif', () => {
  const lastSuperadmin = [user('s1', 'superadmin'), user('u', 'secretary')]
  assert.equal(canToggleUserDisabled(lastSuperadmin[0], true, lastSuperadmin), false)
  assert.equal(canToggleUserDisabled(lastSuperadmin[1], true, lastSuperadmin), true)
  assert.equal(canToggleUserDisabled(lastSuperadmin[0], false, lastSuperadmin), true)

  const twoSuperadmins = [
    user('s1', 'superadmin'),
    user('s2', 'superadmin'),
  ]
  assert.equal(canToggleUserDisabled(twoSuperadmins[0], true, twoSuperadmins), true)
})
