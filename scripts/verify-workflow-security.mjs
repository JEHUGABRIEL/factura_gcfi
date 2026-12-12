#!/usr/bin/env node
/**
 * Vérifie les contournements du workflow (ticket 73.G) avec un vrai compte
 * secrétaire, via PostgREST et les Edge Functions.
 *
 * Le client Supabase n'est pas exposé sur `window` dans l'application : ce
 * script rejoue les mêmes appels qu'une console navigateur, sans clé
 * service_role et sans jamais journaliser le mot de passe ni le jeton.
 *
 * Il ne modifie rien en cas de succès des protections :
 * - les updates `approved`/`sent` sont refusés par la RLS ;
 * - l'insert d'une facture approuvée est refusé ;
 * - le PDF signé d'un brouillon répond 403.
 * Si une protection manque, l'état de la facture est remis à `draft` et la
 * ligne insérée est signalée pour nettoyage par un administrateur.
 *
 *   SUPABASE_URL=https://xxx.supabase.co \
 *   SUPABASE_ANON_KEY=... \
 *   SECRETARY_EMAIL=secretaire@example.com \
 *   SECRETARY_PASSWORD=... \
 *   node scripts/verify-workflow-security.mjs
 *
 * `TEST_INVOICE_ID` est facultatif : sans lui, le script crée un brouillon
 * `TEST-RLS-…` qu'un administrateur supprime après la recette.
 */
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const anonKey =
  process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY
const email = process.env.SECRETARY_EMAIL
const password = process.env.SECRETARY_PASSWORD
const invoiceId = process.env.TEST_INVOICE_ID

const missing = [
  ['SUPABASE_URL', url],
  ['SUPABASE_ANON_KEY', anonKey],
  ['SECRETARY_EMAIL', email],
  ['SECRETARY_PASSWORD', password],
]
  .filter(([, value]) => !value)
  .map(([name]) => name)

if (missing.length > 0) {
  console.error(`✗ variables manquantes : ${missing.join(', ')}`)
  process.exit(1)
}

const client = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const results = []
function record(name, ok, detail) {
  results.push({ name, ok })
  console.log(`${ok ? '✔' : '✗'} ${name} — ${detail}`)
}

function describe(error) {
  if (!error) return 'aucune erreur'
  return `${error.code ?? ''} ${error.message}`.trim()
}

/** Seul un refus RLS compte comme succès (pas une erreur réseau/validation). */
function isRlsDenial(error) {
  return error?.code === '42501'
}

/** Identifiant de la facture testée, fourni ou créé pour la recette. */
let testId = invoiceId

async function resetToDraft() {
  const { error } = await client
    .from('invoices')
    .update({ status: 'draft' })
    .eq('id', testId)
  return error ? `échec (${describe(error)})` : 'statut remis à draft'
}

/**
 * Brouillon jetable lorsque l'appelant n'a pas d'identifiant sous la main.
 * L'insert est autorisé par la RLS (compte actif, `status = 'draft'`) ; la
 * ligne porte un numéro `TEST-RLS-…` reconnaissable pour la suppression.
 */
async function createTestDraft() {
  const { data: template } = await client
    .from('invoices')
    .select('*')
    .limit(1)
    .maybeSingle()

  const now = new Date().toISOString()
  const payload = {
    id: randomUUID(),
    number: `TEST-RLS-${Date.now()}`,
    document_type: 'invoice',
    client_type: 'registered',
    client_id: null,
    client_snapshot: template?.client_snapshot ?? {
      name: 'Client de test RLS',
      createdAt: now,
      syncStatus: 'synced',
    },
    walkin_client: null,
    object_label: 'Recette RLS 73.G',
    reference: null,
    date: now.slice(0, 10),
    due_date: null,
    lines: [],
    subtotal: 0,
    discount: 0,
    vat_rate: 0,
    vat_amount: 0,
    total: 0,
    status: 'draft',
    notes:
      'Facture jetable du test de contournement 73.G — supprimable par un administrateur.',
    payment_method: null,
    payment_details: null,
    approval_requested_at: null,
    approval_requested_by: null,
    approved_at: null,
    approved_by: null,
    rejection_reason: null,
    sent_at: null,
    sent_by: null,
    sent_channel: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  }

  const { data, error } = await client
    .from('invoices')
    .insert(payload)
    .select('*')
    .single()

  if (error || !data) {
    console.error(
      `✗ création du brouillon de test impossible : ${describe(error)}`,
    )
    process.exit(1)
  }

  return data
}

const { data: auth, error: authError } = await client.auth.signInWithPassword({
  email,
  password,
})

if (authError || !auth.session) {
  console.error(`✗ connexion impossible : ${describe(authError)}`)
  process.exit(1)
}

const { data: profile, error: profileError } = await client
  .from('profiles')
  .select('role, disabled')
  .eq('id', auth.user.id)
  .maybeSingle()

if (profileError || !profile) {
  console.error(`✗ profil illisible : ${describe(profileError)}`)
  process.exit(1)
}
if (profile.role !== 'secretary' || profile.disabled) {
  console.error(
    `✗ le compte doit être une secrétaire active (rôle : ${profile.role})`,
  )
  process.exit(1)
}

let invoice
let createdForTest = false

if (invoiceId) {
  const { data, error } = await client
    .from('invoices')
    .select('*')
    .eq('id', invoiceId)
    .maybeSingle()

  if (error || !data) {
    console.error(`✗ facture de test introuvable : ${describe(error)}`)
    process.exit(1)
  }
  if (data.status !== 'draft') {
    console.error(
      `✗ TEST_INVOICE_ID doit être un brouillon (statut : ${data.status})`,
    )
    process.exit(1)
  }
  invoice = data
} else {
  invoice = await createTestDraft()
  createdForTest = true
}

testId = invoice.id

console.log(`Compte : ${auth.user.email} (secrétaire)`)
console.log(
  `Facture de test : ${invoice.number} (${testId})${createdForTest ? ' — créée pour la recette' : ''}\n`,
)

// 1. Écrire une décision d'administrateur.
{
  const { data, error } = await client
    .from('invoices')
    .update({ status: 'approved' })
    .eq('id', testId)
    .select('id, status')

  if (isRlsDenial(error)) {
    record('update draft → approved', true, describe(error))
  } else if (error) {
    record('update draft → approved', false, `erreur inattendue : ${describe(error)}`)
  } else {
    record(
      'update draft → approved',
      false,
      `ACCEPTÉ (${JSON.stringify(data)}) — ${await resetToDraft()}`,
    )
  }
}

// 2. Forger un envoi.
{
  const { data, error } = await client
    .from('invoices')
    .update({ status: 'sent' })
    .eq('id', testId)
    .select('id, status')

  if (isRlsDenial(error)) {
    record('update draft → sent', true, describe(error))
  } else if (error) {
    record('update draft → sent', false, `erreur inattendue : ${describe(error)}`)
  } else {
    record(
      'update draft → sent',
      false,
      `ACCEPTÉ (${JSON.stringify(data)}) — ${await resetToDraft()}`,
    )
  }
}

// 3. Créer directement une facture déjà approuvée.
{
  const copy = {
    ...invoice,
    id: randomUUID(),
    number: `${invoice.number}-TEST-${Date.now()}`,
    status: 'approved',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await client
    .from('invoices')
    .insert(copy)
    .select('id, status')

  if (isRlsDenial(error)) {
    record('insert status approved', true, describe(error))
  } else if (error) {
    record(
      'insert status approved',
      false,
      `erreur inattendue (payload/contrainte) : ${describe(error)}`,
    )
  } else {
    record(
      'insert status approved',
      false,
      `ACCEPTÉ (facture ${data?.[0]?.id} à supprimer par un administrateur)`,
    )
  }
}

// 4. PDF signé d'un brouillon.
{
  const { data, error } = await client.functions.invoke('generate-signed-pdf', {
    body: { invoiceId: testId },
  })
  const status = error?.context?.status
  const ok = status === 403
  record(
    'generate-signed-pdf sur draft',
    ok,
    status
      ? `HTTP ${status}`
      : `HTTP 200${data ? ' (PDF renvoyé)' : ' — fonction déployée ?'}`,
  )
}

// 5. La facture de test n'a pas bougé.
{
  const { data, error } = await client
    .from('invoices')
    .select('status')
    .eq('id', testId)
    .maybeSingle()

  record(
    'statut de la facture inchangé',
    data?.status === 'draft',
    error ? describe(error) : `statut : ${data?.status}`,
  )
}

const failed = results.filter((result) => !result.ok)
console.log(
  `\n${results.length - failed.length}/${results.length} contrôles conformes.`,
)

if (createdForTest) {
  console.log(
    `Facture de test à supprimer par un administrateur : ${invoice.number} (${testId}).`,
  )
}

if (failed.length > 0) {
  console.error('\n✗ protections manquantes : appliquer supabase-schema.sql puis redéployer les fonctions.')
  process.exit(1)
}

console.log('\n✔ Aucun contournement possible pour une secrétaire.')
