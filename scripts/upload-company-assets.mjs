#!/usr/bin/env node
/**
 * Envoie la signature et le cachet de l'entreprise dans le bucket privé
 * `company-assets` (ticket 73).
 *
 * Fichiers attendus : `supabase/company-assets/signature.png` et
 * `supabase/company-assets/cachet.png` (PNG, 1 Mo maximum).
 *
 * Ticket 81 : le bucket est privé et n'a **aucune policy** sur storage.objects.
 * Aucun compte, même superadmin, ne peut lire ou écrire ces fichiers depuis
 * le client : seul `service_role` (qui contourne la RLS) y accède, côté serveur
 * via les Edge Functions et ici via ce script local.
 *
 * Dry-run par défaut :
 *   SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \
 *   npm run assets:upload              # vérifie les fichiers
 *   npm run assets:upload -- --apply   # envoie réellement les images
 *
 * `--force` autorise le remplacement d'un fichier déjà présent (l'API Storage
 * écrase alors la version précédente avec `upsert: true`).
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const BUCKET = 'company-assets'
const FILE_NAMES = ['signature.png', 'cachet.png']
const REMOTE_STAMP_NAME = 'cachet(1).png'
const MAX_BYTES = 1024 * 1024
/** Octets d'en-tête d'un PNG : 89 50 4E 47 0D 0A 1A 0A. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceDir = path.join(root, 'supabase', 'company-assets')
const apply = process.argv.includes('--apply')
const force = process.argv.includes('--force')

// Les clés publiques vivent déjà dans `.env.local` : inutile de les recopier.
// Seule SUPABASE_SERVICE_ROLE_KEY reste à fournir par l'environnement.
const envLocal = path.join(root, '.env.local')
if (existsSync(envLocal)) {
  for (const line of readFileSync(envLocal, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (!match || line.trimStart().startsWith('#')) continue
    if (process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  }
}

function readEnv(...names) {
  for (const name of names) {
    const value = process.env[name]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}

function isPng(buffer) {
  return PNG_SIGNATURE.every((byte, index) => buffer[index] === byte)
}

function inspect(name) {
  const file = path.join(sourceDir, name)
  if (!existsSync(file)) fail(`fichier manquant : ${path.relative(root, file)}`)

  const buffer = readFileSync(file)
  if (!isPng(buffer)) fail(`${name} n'est pas un PNG valide`)
  if (buffer.length > MAX_BYTES) {
    fail(`${name} dépasse ${MAX_BYTES} octets (bucket limité à 1 Mo)`)
  }

  const size = statSync(file).size
  return { name: name === 'cachet.png' ? REMOTE_STAMP_NAME : name, file, buffer, size }
}

const url = readEnv('SUPABASE_URL', 'VITE_SUPABASE_URL')
const serviceRoleKey = readEnv('SUPABASE_SERVICE_ROLE_KEY')

if (!url) fail('SUPABASE_URL (ou VITE_SUPABASE_URL) est vide')
if (!serviceRoleKey) fail('SUPABASE_SERVICE_ROLE_KEY est vide (clé service_role)')

const assets = FILE_NAMES.map(inspect)

console.log(`Bucket : ${BUCKET} (privé) — ${url}`)
for (const asset of assets) {
  console.log(
    `  ${asset.name} : ${path.relative(root, asset.file)} (${asset.size} octets)`,
  )
}

// service_role contourne la RLS : c'est le seul accès autorisé au bucket.
const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

console.log('Accès : service_role (serveur uniquement)')

if (!apply) {
  console.log(
    '\n→ dry-run : relancer avec `npm run assets:upload -- --apply` pour envoyer.',
  )
  process.exit(0)
}

let failed = 0
for (const asset of assets) {
  const { data: existing } = await supabase.storage
    .from(BUCKET)
    .list('', { search: asset.name })

  if (!force && existing?.some((item) => item.name === asset.name)) {
    console.log(`= ${asset.name} : déjà présent (relancer avec --force)`)
    continue
  }

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(asset.name, asset.buffer, { contentType: 'image/png', upsert: true })

  if (error) {
    failed += 1
    console.error(`✗ ${asset.name} : ${error.message}`)
    continue
  }

  console.log(`✓ ${asset.name} envoyé`)
}

if (failed > 0) process.exit(1)
console.log('\nBucket company-assets à jour.')
