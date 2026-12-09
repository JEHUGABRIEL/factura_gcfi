import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isValidEmail, profileRowToManagedUser } from './userProfiles.ts'

test('profileRowToManagedUser : convertit une ligne Supabase', () => {
  const user = profileRowToManagedUser({
    id: 'user-1',
    email: ' Alice@Example.CF ',
    full_name: ' Alice Nguérékata ',
    role: 'admin',
    disabled: true,
    created_at: '2026-12-01T08:30:00.000Z',
  })

  assert.deepEqual(user, {
    id: 'user-1',
    email: 'Alice@Example.CF',
    fullName: 'Alice Nguérékata',
    role: 'admin',
    disabled: true,
    createdAt: '2026-12-01T08:30:00.000Z',
  })
})

test('profileRowToManagedUser : valeurs de repli sûres', () => {
  const user = profileRowToManagedUser({
    id: 'user-2',
    email: 'secretary@example.cf',
    full_name: null,
    role: 'disabled',
    disabled: null,
    created_at: null,
  })

  assert.equal(user.fullName, 'secretary')
  assert.equal(user.role, 'secretary')
  assert.equal(user.disabled, false)
  assert.equal(user.createdAt, '')
})

test('isValidEmail : refuse les adresses incomplètes', () => {
  assert.equal(isValidEmail('admin@example.cf'), true)
  assert.equal(isValidEmail(' admin@example.cf '), true)
  assert.equal(isValidEmail('admin@example'), false)
  assert.equal(isValidEmail('admin.example.cf'), false)
  assert.equal(isValidEmail(''), false)
})
