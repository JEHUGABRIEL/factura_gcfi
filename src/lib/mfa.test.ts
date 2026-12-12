import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Factor } from '@supabase/supabase-js'
import {
  isMfaChallengeRequired,
  mfaErrorMessage,
  normalizeTotpCode,
  verifiedTotpFactors,
} from './mfa.ts'

function factor(
  id: string,
  factorType: 'totp' | 'phone',
  status: 'verified' | 'unverified',
): Factor {
  return {
    id,
    factor_type: factorType,
    status,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  } as Factor
}

test('isMfaChallengeRequired : seulement si le niveau aal2 est attendu', () => {
  assert.equal(isMfaChallengeRequired('aal1', 'aal2'), true)
  assert.equal(isMfaChallengeRequired('aal2', 'aal2'), false)
  assert.equal(isMfaChallengeRequired('aal1', 'aal1'), false)
  assert.equal(isMfaChallengeRequired(null, 'aal2'), true)
  assert.equal(isMfaChallengeRequired('aal1', null), false)
})

test('verifiedTotpFactors : ignore les facteurs non vérifiés et non TOTP', () => {
  const factors = [
    factor('totp-ok', 'totp', 'verified'),
    factor('totp-pending', 'totp', 'unverified'),
    factor('phone-ok', 'phone', 'verified'),
  ]

  assert.deepEqual(
    verifiedTotpFactors(factors).map((item) => item.id),
    ['totp-ok'],
  )
  assert.deepEqual(verifiedTotpFactors(null), [])
})

test('normalizeTotpCode : conserve six chiffres maximum', () => {
  assert.equal(normalizeTotpCode('12 34-56'), '123456')
  assert.equal(normalizeTotpCode('1234567'), '123456')
  assert.equal(normalizeTotpCode('abc'), '')
})

test('mfaErrorMessage : message français pour un code invalide', () => {
  assert.match(mfaErrorMessage({ message: 'Invalid TOTP code' }), /Code incorrect/)
  assert.match(mfaErrorMessage({ message: 'Too many requests' }), /Trop de tentatives/)
})
