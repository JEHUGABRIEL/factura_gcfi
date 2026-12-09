import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activeSuperadminCount,
  canChangeUserRole,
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

test('canChangeUserRole : refuse de rétrograder le dernier superadmin actif', () => {
  const lastSuperadmin = [user('s1', 'superadmin'), user('u', 'secretary')]
  assert.equal(canChangeUserRole(lastSuperadmin[0], 'admin', lastSuperadmin), false)
  assert.equal(
    canChangeUserRole(lastSuperadmin[0], 'superadmin', lastSuperadmin),
    true,
  )

  const twoSuperadmins = [
    user('s1', 'superadmin'),
    user('s2', 'superadmin'),
  ]
  assert.equal(
    canChangeUserRole(twoSuperadmins[0], 'secretary', twoSuperadmins),
    true,
  )
})

test('canChangeUserRole : un superadmin désactivé ne bloque pas', () => {
  const target = user('s1', 'superadmin', true)
  const users = [target, user('s2', 'superadmin')]

  assert.equal(canChangeUserRole(target, 'secretary', users), true)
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
