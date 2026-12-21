import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  canChangeStatus,
  canDeleteInvoice,
  canEditInvoice,
  canExportData,
  canManageUsers,
  canResetDatabase,
  canViewActivityLog,
} from './permissions.ts'
import type { Invoice } from '../db/db.ts'
import type { UserRole } from './roles.ts'

function readRepoFile(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
}

/** Tous les SQL appliqués à la base : schéma complet puis migrations. */
function sqlFiles(): { name: string; sql: string }[] {
  const migrations = readdirSync(
    new URL('../../supabase/migrations', import.meta.url),
  )
    .filter((file) => file.endsWith('.sql'))
    .sort()
  return [
    { name: 'supabase-schema.sql', sql: readRepoFile('supabase-schema.sql') },
    ...migrations.map((file) => ({
      name: `supabase/migrations/${file}`,
      sql: readRepoFile(`supabase/migrations/${file}`),
    })),
  ]
}

/** Les commentaires SQL ne doivent pas déclencher les contrôles statiques. */
function withoutSqlComments(sql: string): string {
  return sql.replace(/--.*$/gm, '')
}

const schema = readRepoFile('supabase-schema.sql')
  .replace(/--.*$/gm, '')
  .replace(/\s+/g, ' ')
  .trim()

const sharedAuth = readRepoFile('supabase/functions/_shared/auth.ts')

const TABLES = [
  'clients',
  'products',
  'invoices',
  'invoice_history',
  'profiles',
  'security_events',
]

function functionBlock(name: string): string {
  const start = schema.indexOf(`create or replace function public.${name}()`)
  assert.notEqual(start, -1, `fonction ${name} introuvable dans le schéma`)
  const end = schema.indexOf('$$;', start)
  assert.notEqual(end, -1, `fin de la fonction ${name} introuvable`)
  return schema.slice(start, end + 3)
}

function policyBlock(name: string): string {
  const start = schema.indexOf(`create policy "${name}"`)
  assert.notEqual(start, -1, `policy ${name} introuvable dans le schéma`)
  const end = schema.indexOf(';', start)
  assert.notEqual(end, -1, `fin de la policy ${name} introuvable`)
  return schema.slice(start, end + 1)
}

function invoice(status: Invoice['status']): Pick<Invoice, 'status'> {
  return { status }
}

test('schéma : RLS active sur toutes les tables exposées', () => {
  for (const table of TABLES) {
    assert.match(
      schema,
      new RegExp(
        `alter table public\\.${table} enable row level security`,
        'i',
      ),
      `RLS absente sur ${table}`,
    )
  }
})

test('schéma : anon ne reçoit aucun accès aux tables métier', () => {
  assert.match(
    schema,
    /revoke all on public\.clients, public\.products, public\.invoices, public\.invoice_history from anon;/i,
  )
  assert.match(schema, /revoke all on public\.profiles from anon;/i)
  assert.doesNotMatch(schema, /grant [^;]+ on public\.\w+ to anon/i)
})

test('schéma : service_role peut lire et mettre à jour les factures (ticket 83)', () => {
  assert.match(
    schema,
    /grant select, update on public\.invoices to service_role;/i,
  )
})

test('schéma : les droits qui contournent la RLS sont révoqués', () => {
  assert.match(
    schema,
    /revoke truncate, trigger, references on public\.clients, public\.products, public\.invoices, public\.invoice_history, public\.profiles from anon, authenticated;/i,
  )
})

test('schéma : profiles est en lecture seule pour le client', () => {
  assert.match(
    schema,
    /revoke insert, update, delete on public\.profiles from authenticated;/i,
  )
  assert.match(schema, /grant select on public\.profiles to authenticated;/i)
  assert.doesNotMatch(
    schema,
    /grant (?:all|insert|update|delete)[^;]* on public\.profiles to authenticated/i,
  )
})

test('schéma : aucun accès anonyme ou policy permissive', () => {
  const policies = [
    ...schema.matchAll(/create policy "[^"]+"[^;]*;/gi),
  ].map((match) => match[0])

  assert.ok(policies.length >= 15, 'policies métier incomplètes')
  for (const policy of policies) {
    assert.match(policy, /\bto authenticated\b/i, policy)
  }

  assert.doesNotMatch(schema, /\busing\s*\(\s*true\s*\)/i)
  assert.doesNotMatch(schema, /\bwith check\s*\(\s*true\s*\)/i)
})

test('schéma : factures, journal et reset suivent la matrice métier', () => {
  const invoiceUpdate = policyBlock('invoices_update_by_role')
  assert.match(invoiceUpdate, /public\.is_admin\(\)/i)
  assert.match(invoiceUpdate, /public\.is_active_staff\(\)/i)
  assert.match(invoiceUpdate, /status in \('draft', 'ready', 'rejected'\)/i)
  assert.doesNotMatch(invoiceUpdate, /status in \('draft', 'sent'\)/i)
  assert.match(invoiceUpdate, /status in \('draft', 'ready', 'pending_approval', 'rejected'\)/i)
  assert.match(invoiceUpdate, /deleted_at is null/i)

  assert.match(
    policyBlock('invoices_delete_admin'),
    /using \(public\.is_admin\(\) and status in \('draft', 'rejected'\)\)/i,
  )
  assert.match(
    policyBlock('invoice_history_select_admin'),
    /using \(public\.is_admin\(\)\)/i,
  )

  for (const name of ['is_superadmin', 'is_active_staff', 'is_admin']) {
    const block = functionBlock(name)
    assert.match(block, /security definer/i)
    assert.match(block, /set search_path = ''/i)
    assert.match(block, /disabled = false/i)
  }

  const reset = functionBlock('reset_demo_database')
  assert.match(reset, /if not public\.is_superadmin\(\) then/i)
  assert.match(reset, /errcode = '42501'/i)
})

test('paiements : DELETE RLS réservé aux administrateurs MFA', () => {
  assert.match(
    schema,
    /create policy payments_delete on public\.payments for delete to authenticated using\(public\.is_admin\(\)\)/i,
  )
  assert.match(
    schema,
    /create policy payments_update on public\.payments for update to authenticated using\(public\.is_active_staff\(\) and \(deleted_at is null or public\.is_admin\(\)\)\) with check\(public\.is_active_staff\(\) and \(deleted_at is null or public\.is_admin\(\)\)\)/i,
  )
  assert.match(schema, /create trigger payments_guard_update before update on public\.payments/i)
  assert.match(schema, /new\.amount is distinct from old\.amount[\s\S]*new\.deleted_at is distinct from old\.deleted_at/i)
})

test('approbation réservée aux admins AAL2 et PDF signé au personnel actif', () => {
  const adminHelper = functionBlock('is_admin')
  assert.match(adminHelper, /current_setting\('request\.jwt\.claims',\s*true\)[\s\S]*->>\s*'aal'[\s\S]*=\s*'aal2'/i)
  assert.match(adminHelper, /role in \('admin', 'superadmin'\)/i)
  assert.match(policyBlock('invoices_update_by_role'), /public\.is_admin\(\)/i)
  assert.match(functionBlock('audit_invoice_transition'), /not public\.is_admin\(\)[\s\S]*new\.status = 'approved'/i)

  const edgeAuth = readRepoFile('supabase/functions/_shared/auth.ts')
  assert.match(edgeAuth, /function hasVerifiedSecondFactor[\s\S]*claims\.aal === 'aal2'/)
  assert.match(edgeAuth, /access !== 'staff' && !hasVerifiedSecondFactor\(authorization\)/)
  assert.match(readRepoFile('supabase/functions/generate-signed-pdf/handler.ts'), /requireActiveStaff\(req\)/)

  for (const page of ['src/pages/Approvals.tsx', 'src/pages/InvoiceDetail.tsx']) {
    const source = readRepoFile(page)
    assert.match(source, /useMfaAssurance/)
    assert.match(source, /settings\/mfa/)
  }
  assert.match(readRepoFile('src/pages/Approvals.tsx'), /disabled=\{busyId === invoice\.id \|\| mfaLoading \|\| !mfaVerified\}/)
  assert.match(readRepoFile('src/hooks/useMfaAssurance.ts'), /getAuthenticatorAssuranceLevel\(\)/)
  assert.match(readRepoFile('src/App.tsx'), /path="settings\/mfa"[\s\S]*<Security \/>/)
})

test('ticket 70 : journal append-only et événements de sécurité', () => {
  assert.match(
    schema,
    /grant select, insert on public\.invoice_history to authenticated;/i,
  )
  assert.match(
    schema,
    /revoke update, delete on public\.invoice_history from authenticated;/i,
  )
  assert.doesNotMatch(
    schema,
    /create policy "invoice_history_update_active"/i,
  )
  assert.doesNotMatch(
    schema,
    /create policy "invoice_history_delete_admin"/i,
  )

  const guard = functionBlock('guard_invoice_history')
  assert.match(guard, /factura\.allow_history_reset/i)
  assert.match(guard, /errcode = '42501'/i)
  assert.match(
    functionBlock('reset_demo_database'),
    /set_config\('factura\.allow_history_reset', 'on', true\)/i,
  )

  assert.match(
    schema,
    /create table if not exists public\.security_events/i,
  )
  assert.match(schema, /create trigger security_events_immutable/i)
  assert.match(
    schema,
    /revoke all on public\.security_events from anon, authenticated, service_role;/i,
  )
  assert.match(
    policyBlock('security_events_select_admin'),
    /using \(public\.is_admin\(\)\)/i,
  )
  assert.doesNotMatch(
    schema,
    /grant (?:all|insert|update|delete)[^;]* on public\.security_events to authenticated/i,
  )
})

test('ticket 70 : Edge Functions, connexion et push câblés aux alertes', () => {
  const security = readRepoFile('supabase/functions/_shared/security.ts')
  assert.match(security, /security_events/i)
  assert.match(security, /sendEmail/i)

  assert.match(
    readRepoFile('supabase/functions/create-user/index.ts'),
    /recordSecurityEvent/,
  )
  assert.match(
    readRepoFile('supabase/functions/manage-user/index.ts'),
    /recordSecurityEvent/,
  )
  for (const path of [
    'supabase/functions/generate-signed-pdf/handler.ts',
    'supabase/functions/send-invoice-email/handler.ts',
  ]) {
    assert.match(readRepoFile(path), /sendSecurityAlert/, path)
  }

  const alert = readRepoFile('supabase/functions/security-alert/index.ts')
  assert.match(alert, /invoice_deleted/)
  assert.match(alert, /requireAdmin/)
  const passwordLogin = readRepoFile('supabase/functions/password-login/handler.ts')
  assert.match(passwordLogin, /outcome === 'invalid'[\s\S]*?recordSecurityEvent[\s\S]*?'login_failed'/)
  assert.match(sharedAuth, /forbidden_admin_function/)
  assert.match(sharedAuth, /sendSecurityAlert/)

  assert.doesNotMatch(readRepoFile('src/pages/Login.tsx'), /reportLoginFailure/)
  for (const path of ['src/pages/Invoices.tsx', 'src/pages/InvoiceDetail.tsx']) {
    assert.match(readRepoFile(path), /reportInvoiceDeletion/, path)
  }
  assert.match(
    readRepoFile('src/lib/sync.ts'),
    /ignoreDuplicates: true/,
  )
})

test('ticket 73.G : la secrétaire ne peut pas décider d’une approbation', () => {
  const invoiceUpdate = policyBlock('invoices_update_by_role')

  // Le statut rejeté est modifiable, mais seul un administrateur peut rejeter.
  assert.match(invoiceUpdate, /status in \('draft', 'ready', 'pending_approval', 'rejected'\)/i)
  assert.doesNotMatch(invoiceUpdate, /'sent'/i)
  assert.doesNotMatch(invoiceUpdate, /'approved'/i)
  assert.match(functionBlock('audit_invoice_transition'), /not public\.is_admin\(\)[\s\S]*new\.status = 'rejected'/i)

  // L'ancienne policy d'envoi direct doit être supprimée, pas conservée.
  assert.doesNotMatch(
    schema,
    /create policy "invoices_send_approved"/i,
  )

  // Un insert direct ne peut pas non plus créer une facture déjà décidée.
  const invoiceInsert = policyBlock('invoices_insert_active')
  assert.match(
    invoiceInsert,
    /public\.is_admin\(\) or status in \('draft', 'ready', 'pending_approval'\)/i,
  )
})

test('le journal des transitions est produit dans la transaction SQL', () => {
  const audit = functionBlock('audit_invoice_transition')
  assert.match(audit, /auth\.uid\(\)/i)
  assert.match(audit, /from auth\.users/i)
  assert.match(audit, /insert into public\.invoice_history/i)
})

test('contournement console : une secrétaire ne peut pas modifier une facture sent', () => {
  const invoiceUpdate = policyBlock('invoices_update_by_role')

  assert.match(invoiceUpdate, /status in \('draft', 'ready', 'rejected'\)/i)
  assert.doesNotMatch(invoiceUpdate, /status in \('draft', 'sent'\)/i)
  assert.match(
    invoiceUpdate,
    /public\.is_admin\(\) or \( public\.is_active_staff\(\) and status in \('draft', 'ready', 'rejected'\) and deleted_at is null \)/i,
  )
})

test('Edge Functions : JWT et rôle vérifiés avant les actions sur les profils', () => {
  const create = readRepoFile('supabase/functions/create-user/index.ts')
  assert.match(create, /requireSuperadmin\(req\)/)
  assert.ok(create.indexOf('await requireSuperadmin') < create.indexOf('const body ='))

  const manage = readRepoFile('supabase/functions/manage-user/index.ts')
  assert.match(manage, /resettingPassword\s*\? await requireAdmin\(req\)\s*:\s*await requireSuperadmin\(req\)/)
  assert.ok(manage.indexOf('await requireAdmin') < manage.indexOf(".from('profiles')", manage.indexOf('const userId')))
  assert.match(manage, /user\.id === userId \|\| target\.role === 'superadmin' \|\| body\.role === 'superadmin'/)

  assert.match(sharedAuth, /req\.headers\.get\('Authorization'\)/i)
  assert.match(sharedAuth, /caller\.auth\.getUser\(\)/i)
  assert.match(sharedAuth, /from\('profiles'\)/i)
  // Le contrôle est centralisé dans `allows()` : le rôle doit être comparé
  // explicitement à `superadmin` (forme positive ou négative).
  assert.match(sharedAuth, /profile\.role (?:===|!==) 'superadmin'/i)
  assert.match(sharedAuth, /profile\.disabled === true/i)
  assert.match(sharedAuth, /new HttpError\(403,/i)
})

test('permissions client : contrôles rejoués sans session réelle', () => {
  const roles: (UserRole | null | undefined)[] = [
    'secretary',
    'admin',
    'superadmin',
    null,
    undefined,
  ]

  const expected = {
    secretary: {
      editDraft: true,
      editSent: false,
      changeDraft: true,
      changeSent: false,
      changePaid: false,
      delete: false,
      activity: false,
      export: false,
      users: false,
      reset: false,
    },
    admin: {
      editDraft: true,
      editSent: false,
      changeDraft: true,
      changeSent: false,
      changePaid: false,
      delete: true,
      activity: true,
      export: true,
      users: false,
      reset: false,
    },
    superadmin: {
      editDraft: true,
      editSent: false,
      changeDraft: true,
      changeSent: false,
      changePaid: false,
      delete: true,
      activity: true,
      export: true,
      users: true,
      reset: true,
    },
  } as const

  for (const role of roles) {
    const rights =
      role === null || role === undefined ? undefined : expected[role]

    assert.equal(
      canEditInvoice(invoice('draft'), role),
      rights?.editDraft ?? false,
    )
    assert.equal(
      canEditInvoice(invoice('sent'), role),
      rights?.editSent ?? false,
    )
    assert.equal(
      canChangeStatus(invoice('draft'), role),
      rights?.changeDraft ?? false,
    )
    assert.equal(
      canChangeStatus(invoice('sent'), role),
      rights?.changeSent ?? false,
    )
    assert.equal(
      canChangeStatus(invoice('paid'), role),
      rights?.changePaid ?? false,
    )
    assert.equal(canDeleteInvoice(role), rights?.delete ?? false)
    assert.equal(canViewActivityLog(role), rights?.activity ?? false)
    assert.equal(canExportData(role), rights?.export ?? false)
    assert.equal(canManageUsers(role), rights?.users ?? false)
    assert.equal(canResetDatabase(role), rights?.reset ?? false)
  }
})

test('schéma : le bucket company-assets est privé et sans policy authentifiée', () => {
  // Bucket privé : `public = false` dans l'insert/upsert de storage.buckets.
  assert.match(
    schema,
    /insert into storage\.buckets[^;]*'company-assets'[^;]*false/i,
  )

  // Ticket 81 : aucun rôle (admin et superadmin compris) n'accède au bucket.
  // Seul service_role, qui contourne la RLS, y lit et écrit côté serveur.
  assert.doesNotMatch(schema, /create policy "company_assets/i)
  for (const name of [
    'company_assets_maintain',
    'company_assets_select_admin',
    'company_assets_insert_superadmin',
    'company_assets_update_superadmin',
    'company_assets_delete_superadmin',
  ]) {
    assert.match(
      schema,
      new RegExp(`drop policy if exists "${name}" on storage\\.objects`, 'i'),
      name,
    )
  }
  assert.doesNotMatch(schema, /storage\.allow_any_operation/i)
})

test('régression : aucune policy ne peut réouvrir company-assets (ticket 81)', () => {
  const files = sqlFiles()
  assert.ok(
    files.some((file) => file.name.includes('lock_company_assets')),
    'la migration de verrouillage doit rester présente',
  )

  for (const { name, sql } of files) {
    const cleaned = withoutSqlComments(sql)

    // Aucune policy, quel que soit son nom, ne vise le bucket : un simple
    // renommage ne suffit donc pas à contourner le contrôle.
    assert.doesNotMatch(
      cleaned,
      /create policy[^;]*'company-assets'/is,
      `${name} : la signature et le cachet restent hors de portée des rôles clients`,
    )

    // Aucune policy permissive sur storage.objects ne peut exposer le bucket.
    assert.doesNotMatch(
      cleaned,
      /create policy[^;]*storage\.objects[^;]*(?:using|with check)\s*\(\s*true\s*\)/is,
      `${name} : pas de policy storage.objects permissive`,
    )
  }

  // La migration doit supprimer toutes les anciennes policies connues, y
  // compris celles créées avant le ticket 81.
  const migration = files.find((file) =>
    file.name.includes('lock_company_assets'),
  )
  assert.ok(migration)
  for (const name of [
    'company_assets_maintain',
    'company_assets_select_admin',
    'company_assets_insert_superadmin',
    'company_assets_update_superadmin',
    'company_assets_delete_superadmin',
  ]) {
    assert.match(
      migration.sql,
      new RegExp(`drop policy if exists "${name}" on storage\\.objects`, 'i'),
      name,
    )
  }
})

test('serveur : seule l’Edge Function lit la signature et le cachet', () => {
  const assets = readRepoFile(
    'supabase/functions/generate-signed-pdf/assets.ts',
  )
  const handler = readRepoFile('supabase/functions/generate-signed-pdf/handler.ts')
  const renderer = readRepoFile('supabase/functions/generate-signed-pdf/render.ts')

  // Le client service_role est passé à la lecture des PNG, jamais le JWT.
  assert.match(assets, /admin\.storage\.from\('company-assets'\)/i)
  assert.match(assets, /bucket\.download\(path\)/i)
  assert.match(assets, /readPng\('signature\.png'\)/i)
  assert.match(assets, /readPng\('cachet\(1\)\.png'\)/i)
  assert.match(handler, /renderStoredInvoicePdf\(row, caller, admin\)/i)
  assert.match(renderer, /readCompanyImages\(admin\)/i)

  // Plus aucun téléchargement direct depuis le bundle client.
  assert.throws(
    () => readRepoFile('src/lib/assets.ts'),
    /ENOENT/,
    'le module de téléchargement client doit avoir disparu',
  )
})
