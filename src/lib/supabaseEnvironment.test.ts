import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PRODUCTION_SUPABASE_PROJECT_REF,
  isProductionDatabaseBlocked,
  isProductionSupabaseUrl,
  supabaseProjectRef,
} from './supabaseEnvironment.ts'

const productionUrl = `https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`

test('supabaseProjectRef : extrait le ref d’une URL Supabase', () => {
  assert.equal(supabaseProjectRef(productionUrl), PRODUCTION_SUPABASE_PROJECT_REF)
  assert.equal(
    supabaseProjectRef(`${productionUrl}/`),
    PRODUCTION_SUPABASE_PROJECT_REF,
  )
  assert.equal(supabaseProjectRef('https://placeholder.supabase.co'), 'placeholder')
  assert.equal(supabaseProjectRef(undefined), null)
  assert.equal(supabaseProjectRef('pas une url'), null)
})

test('isProductionSupabaseUrl : compare le hostname exact, pas une sous-chaîne', () => {
  assert.equal(isProductionSupabaseUrl(productionUrl), true)
  assert.equal(
    isProductionSupabaseUrl(`https://${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co.exemple.test`),
    false,
  )
  assert.equal(isProductionSupabaseUrl('https://dev-ref.supabase.co'), false)
  assert.equal(isProductionSupabaseUrl(undefined), false)
})

test('garde-fou : bloque la production uniquement en développement', () => {
  assert.equal(
    isProductionDatabaseBlocked({
      isDev: true,
      allowProduction: false,
      url: productionUrl,
    }),
    true,
  )
  assert.equal(
    isProductionDatabaseBlocked({
      isDev: false,
      allowProduction: false,
      url: productionUrl,
    }),
    false,
  )
  assert.equal(
    isProductionDatabaseBlocked({
      isDev: true,
      allowProduction: true,
      url: productionUrl,
    }),
    false,
  )
  assert.equal(
    isProductionDatabaseBlocked({
      isDev: true,
      allowProduction: false,
      url: 'https://dev-ref.supabase.co',
    }),
    false,
  )
  assert.equal(
    isProductionDatabaseBlocked({
      isDev: true,
      allowProduction: false,
      url: undefined,
    }),
    false,
  )
})
