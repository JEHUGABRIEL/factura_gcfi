/**
 * Nettoyage des doublons de clients (ticket 76).
 *
 * `npm run cleanup-duplicates -- --confirm` lit `duplicates-report.json`
 * (produit par `npm run detect-duplicates`), conserve pour chaque groupe la
 * fiche la plus ancienne, réaffecte les factures des autres fiches sur ce
 * maître, puis marque les autres `deleted_at = now()`.
 *
 * Le `client_snapshot` des factures n'est jamais touché : le document émis
 * garde l'identité figée au moment de l'émission.
 *
 * Sans `--confirm`, le script refuse de s'exécuter.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Client } from '../src/db/db.ts'
import { groupClientDuplicates, oldestClient } from '../src/lib/clientDuplicates.ts'
import { patch, resolveRest, selectAll } from './lib/supabase-rest.ts'

type ReportClient = {
  id: string
  name: string
  phone: string | null
  createdAt: string
}

type Report = {
  generatedAt: string
  totalClients: number
  groups: {
    key: string
    reason: string
    masterId: string | null
    clients: ReportClient[]
  }[]
}

type RemoteClient = {
  id: string
  name: string
  phone: string | null
  created_at: string
  deleted_at: string | null
}

const REPORT_PATH = resolve(process.cwd(), 'duplicates-report.json')

function toClient(row: ReportClient): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? undefined,
    createdAt: row.createdAt,
    syncStatus: 'synced',
  }
}

function filterValue(value: string): string {
  return encodeURIComponent(value)
}

async function countInvoices(
  rest: Awaited<ReturnType<typeof resolveRest>>,
  clientId: string,
): Promise<number> {
  const rows = await selectAll<{ id: string }>(
    rest,
    'invoices',
    `select=id&client_id=eq.${filterValue(clientId)}`,
  )
  return rows.length
}

async function activeClients(
  rest: Awaited<ReturnType<typeof resolveRest>>,
): Promise<Client[]> {
  const rows = await selectAll<RemoteClient>(
    rest,
    'clients',
    'select=id,name,phone,created_at,deleted_at&deleted_at=is.null&order=created_at.asc',
  )
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    phone: row.phone ?? undefined,
    createdAt: row.created_at,
    syncStatus: 'synced',
  }))
}

async function main() {
  if (!process.argv.includes('--confirm')) {
    console.error(
      'Refus : aucune modification. Relancez avec `npm run cleanup-duplicates -- --confirm` après avoir relu duplicates-report.json.',
    )
    process.exitCode = 1
    return
  }

  const report = JSON.parse(await readFile(REPORT_PATH, 'utf8')) as Report
  if (report.groups.length === 0) {
    console.log('Le rapport ne contient aucun doublon : rien à nettoyer.')
    return
  }

  const rest = await resolveRest()
  const before = await activeClients(rest)
  console.log(
    `Avant : ${before.length} client(s) actif(s), ${report.groups.length} groupe(s) de doublons dans le rapport du ${report.generatedAt}.`,
  )

  const now = new Date().toISOString()
  let mergedClients = 0
  let movedInvoices = 0

  for (const group of report.groups) {
    const clients = group.clients.map(toClient)
    const master = oldestClient(clients)
    if (!master?.id) {
      console.warn(`Groupe ${group.key} ignoré : aucun maître identifiable.`)
      continue
    }

    const duplicates = clients.filter((client) => client.id !== master.id)
    console.log(
      `\n[${group.reason === 'phone' ? 'téléphone' : 'nom'}] maître : ${master.name}${master.phone ? ` (${master.phone})` : ''}`,
    )

    for (const duplicate of duplicates) {
      if (!duplicate.id) continue

      const invoices = await countInvoices(rest, duplicate.id)
      const updated = await patch(
        rest,
        'invoices',
        `client_id=eq.${filterValue(duplicate.id)}`,
        { client_id: master.id },
      )
      const deleted = await patch(
        rest,
        'clients',
        `id=eq.${filterValue(duplicate.id)}`,
        { deleted_at: now },
      )

      movedInvoices += updated
      if (deleted > 0) mergedClients += 1

      console.log(
        `  ${duplicate.name}${duplicate.phone ? ` (${duplicate.phone})` : ''} : ${invoices} facture(s) → ${master.name}, fiche supprimée.`,
      )
    }
  }

  const after = await activeClients(rest)
  const remaining = groupClientDuplicates(after)

  console.log(
    `\nAprès : ${after.length} client(s) actif(s), ${mergedClients} fiche(s) supprimée(s), ${movedInvoices} facture(s) réaffectée(s).`,
  )
  if (remaining.length === 0) {
    console.log('Aucun doublon restant dans la table clients.')
  } else {
    console.warn(
      `${remaining.length} groupe(s) subsistent (rapport incomplet ou fiches créées entre-temps) : relancez npm run detect-duplicates.`,
    )
    process.exitCode = 1
  }
}

main().catch((error: unknown) => {
  console.error(
    `\nNettoyage interrompu : ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
})
