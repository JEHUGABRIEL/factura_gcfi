import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMAIL_NOT_CONFIRMED_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  isAuthRateLimitError,
  isEmailConfirmed,
  isEmailNotConfirmedError,
  passwordResetErrorMessage,
  signInErrorMessage,
} from './authSecurity.ts'

test('isEmailConfirmed : exige une confirmation email réelle', () => {
  assert.equal(isEmailConfirmed({ email_confirmed_at: '2026-01-01' }), true)
  assert.equal(isEmailConfirmed({ email_confirmed_at: null }), false)
  assert.equal(isEmailConfirmed({}), false)
  assert.equal(isEmailConfirmed(null), false)
})

test('isEmailNotConfirmedError : reconnaît le code et le message Supabase', () => {
  assert.equal(
    isEmailNotConfirmedError({
      code: 'email_not_confirmed',
      message: 'Email not confirmed',
    }),
    true,
  )
  assert.equal(
    isEmailNotConfirmedError({ message: 'Email not confirmed' }),
    true,
  )
  assert.equal(
    isEmailNotConfirmedError({ message: 'Invalid login credentials' }),
    false,
  )
})

test('isAuthRateLimitError : reconnaît les limites Supabase', () => {
  assert.equal(
    isAuthRateLimitError({ code: 'over_email_send_rate_limit' }),
    true,
  )
  assert.equal(isAuthRateLimitError({ message: 'Too many requests' }), true)
  assert.match(signInErrorMessage({ status: 429 }), /Trop de tentatives/)
  assert.match(signInErrorMessage({ status: 429, retryAfter: 900 }), /15 min/)
  assert.match(signInErrorMessage({ status: 429, retryAfter: 12 }), /12 s/)
  assert.equal(isAuthRateLimitError({ message: 'Invalid login credentials' }), false)
})

test('signInErrorMessage : email non confirmé, limite de débit, sinon neutre', () => {
  assert.equal(
    signInErrorMessage({ code: 'email_not_confirmed' }),
    EMAIL_NOT_CONFIRMED_MESSAGE,
  )
  assert.match(signInErrorMessage({ message: 'Too many requests' }), /Trop de tentatives/)
  assert.equal(
    signInErrorMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' }),
    INVALID_CREDENTIALS_MESSAGE,
  )
})

test('passwordResetErrorMessage : message neutre sauf limite atteinte', () => {
  assert.match(
    passwordResetErrorMessage({ code: 'over_email_send_rate_limit' }),
    /Trop de demandes/,
  )
  assert.doesNotMatch(
    passwordResetErrorMessage({ message: 'User not found' }),
    /Trop de demandes/,
  )
  assert.equal(typeof EMAIL_NOT_CONFIRMED_MESSAGE, 'string')
})
