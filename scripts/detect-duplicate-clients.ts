/**
 * Audit des doublons de clients (ticket 76) — aucune écriture.
 *
 * `npm run detect-duplicates` lit les clients non supprimés dans Supabase,
 * applique les règles de `src/lib/clientDuplicates.ts` (téléphone normalisé
 * prioritaire, puis nom normalisé) et écrit `duplicates-report.json`.
 *
 * IndexedDB n'existe pas sous Node : l'audit porte sur la base partagée, qui
 * est la source de vérité de la production. Le rapport doit être relu à la
 * main avant toute purge (deux « Michel » peuvent être deux personnes).
 */
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Client } from '../src/db/db.ts'
import { groupClientDuplicates, oldestClient } from '../src/lib/clientDuplicates.ts'
import { resolveRest, selectAll } from './lib/supabase-rest.ts'

type RemoteClient = {
  id: string
  name: string
  phone: string | null
  created_at: string
  deleted_at: string | null
}

const REPORT_PATH = resolve(process.cwd(), 'duplicates-report.json')

function toClient(row: RemoteClient): Client {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? undefined,
    createdAt: row.created_at,
    syncStatus: 'synced',
  }
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(date)
}

async function main() {
  const rest = await resolveRest()
  const rows = await selectAll<RemoteClient>(
    rest,
    'clients',
    'select=id,name,phone,created_at,deleted_at&deleted_at=is.null&order=created_at.asc',
  )
  const clients = rows.map(toClient)
  const groups = groupClientDuplicates(clients)

  const report = {
    generatedAt: new Date().toISOString(),
    source: 'supabase',
    totalClients: clients.length,
    duplicateGroups: groups.length,
    clientsInvolved: groups.reduce((total, group) => total + group.clients.length, 0),
    groups: groups.map((group) => {
      const master = oldestClient(group.clients)
      return {
        key: group.key,
        reason: group.reason,
        masterId: master?.id ?? null,
        clients: group.clients.map((client) => ({
          id: client.id,
          name: client.name,
          phone: client.phone ?? null,
          createdAt: client.createdAt,
        })),
      }
    }),
  }

  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

  console.log(
    `Clients actifs : ${clients.length}. Doublons : ${report.duplicateGroups} groupe(s), ${report.clientsInvolved} fiche(s) concernée(s).`,
  )

  for (const group of report.groups) {
    const master = group.clients.find((client) => client.id === group.masterId)
    const others = group.clients.filter((client) => client.id !== group.masterId)
    const label = group.reason === 'phone' ? 'téléphone' : 'nom'
    console.log(
      `\n[${label}] maître proposé : ${master?.name ?? '—'}${master?.phone ? ` (${master.phone})` : ''} — créé le ${master ? formatDate(master.createdAt) : '—'}`,
    )
    for (const other of others) {
      console.log(
        `  à fusionner : ${other.name}${other.phone ? ` (${other.phone})` : ''} — créé le ${formatDate(other.createdAt)}`,
      )
    }
  }

  if (groups.length === 0) {
    console.log('\nAucun doublon détecté : rien à nettoyer.')
  } else {
    console.log(
      `\nRapport écrit dans ${REPORT_PATH}. Aucune modification effectuée.`,
    )
  }
}

main().catch((error: unknown) => {
  console.error(
    `\nAudit impossible : ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
})
