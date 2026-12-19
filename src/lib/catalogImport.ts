import { db, uuid } from '../db/db'
import type { Client, Product } from '../db/db'
import { normalizeClientName, normalizeClientPhone } from './clientDuplicates'
import { buildNewClient } from './clients'
import type { ClientInput } from './clients'
import type { ImportTable } from './importTables'
import { isValidEmail } from './userProfiles'
import { whatsappNumber } from './whatsapp'

export type CatalogKind = 'clients' | 'products'
type ProductInput = Pick<Product, 'name' | 'description' | 'unitPrice' | 'unit'>
type Field = 'name' | 'phone' | 'whatsappPhone' | 'email' | 'address' | 'nif' | 'description' | 'unitPrice' | 'unit'
type Column = { field: Field; title: string; aliases: string[] }

const columns: Record<CatalogKind, Column[]> = {
  clients: [
    { field: 'name', title: 'Nom', aliases: ['client', 'nom client', 'nom du client', 'nom complet', 'raison sociale', 'societe'] },
    { field: 'phone', title: 'Téléphone', aliases: ['tel', 'telephone client', 'numero de telephone', 'mobile'] },
    { field: 'whatsappPhone', title: 'WhatsApp', aliases: ['numero whatsapp', 'telephone whatsapp'] },
    { field: 'email', title: 'Email', aliases: ['e mail', 'courriel', 'adresse email', 'mail'] },
    { field: 'address', title: 'Adresse', aliases: ['adresse client', 'adresse postale'] },
    { field: 'nif', title: 'NIF', aliases: ['numero fiscal', 'identifiant fiscal'] },
  ],
  products: [
    { field: 'name', title: 'Nom', aliases: ['produit', 'nom produit', 'nom du produit', 'designation', 'libelle', 'article'] },
    { field: 'unitPrice', title: 'Prix unitaire', aliases: ['prix', 'pu', 'p u', 'prix fcfa', 'prix unitaire fcfa', 'prix unitaire xaf', 'prix unitaire ht', 'pu ht', 'tarif'] },
    { field: 'description', title: 'Description', aliases: ['details', 'description produit'] },
    { field: 'unit', title: 'Unité', aliases: ['unite de mesure'] },
  ],
}

type Ready = { line: number; name: string; state: 'ready' } & (
  { kind: 'clients'; input: ClientInput } | { kind: 'products'; input: ProductInput }
)
export type CatalogImportRow = Ready | { line: number; name: string; state: 'duplicate' | 'invalid'; reason: string }

function normalizeHeader(value: string) {
  return normalizeClientName(value).replace(/[^a-z0-9]+/g, ' ').trim()
}

export function catalogTemplate(kind: CatalogKind): string {
  return '\uFEFF' + columns[kind].map(column => column.title).join(';') + '\r\n'
}

function findHeader(kind: CatalogKind, table: ImportTable) {
  for (const [index, row] of table.rows.slice(0, 10).entries()) {
    const fields = new Map<Field, number>()
    const repeated = new Set<Field>()
    row.cells.forEach((value, position) => {
      const label = normalizeHeader(value)
      const column = columns[kind].find(option => normalizeHeader(option.title) === label || option.aliases.includes(label))
      if (!column) return
      if (fields.has(column.field)) repeated.add(column.field)
      fields.set(column.field, position)
    })
    if (fields.has('name') && (kind === 'clients' || fields.has('unitPrice'))) {
      return { index, fields, repeated }
    }
  }
}

export function matchingCatalogTables(kind: CatalogKind, tables: ImportTable[]): ImportTable[] {
  return tables.filter(table => findHeader(kind, table))
}

function price(text: string) {
  const value = text.replace(/\s*(?:FCFA|XAF)$/i, '').trim()
  const localized = value.replace(/[\u202f\u00a0 ]/g, '')
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(localized)) return NaN
  if (/\s/.test(value) && !/^\d{1,3}(?:[\u202f\u00a0 ]\d{3})+(?:[.,]\d{1,2})?$/.test(value)) return NaN
  return Number(localized.replace(',', '.'))
}

export function planCatalogImport(kind: CatalogKind, table: ImportTable, clients: Client[], products: Product[]): CatalogImportRow[] {
  const header = findHeader(kind, table)
  if (!header) throw new Error(kind === 'clients'
    ? 'La colonne « Nom » est requise dans les en-têtes.'
    : 'Les colonnes « Nom » et « Prix unitaire » sont requises dans les en-têtes.')
  if (header.repeated.size) {
    const names = columns[kind].filter(column => header.repeated.has(column.field)).map(column => column.title)
    throw new Error(`Colonnes présentes plusieurs fois : ${names.join(', ')}.`)
  }

  // Même priorité que findClientDuplicate : téléphone normalisé, puis nom normalisé.
  const clientsByPhone = new Map<string, string>()
  const clientsByName = new Map<string, string>()
  for (const client of clients) {
    if (client.deletedAt) continue
    const phone = normalizeClientPhone(client.phone)
    if (phone) clientsByPhone.set(phone, client.name)
    clientsByName.set(normalizeClientName(client.name), client.name)
  }
  const knownProducts = new Set(products.filter(product => !product.deletedAt).map(product => normalizeClientName(product.name)))
  return table.rows.slice(header.index + 1).map(({ line, cells }) => {
    const get = (field: Field) => cells[header.fields.get(field) ?? -1]?.trim() ?? ''
    const name = get('name')
    const invalid = (reason: string): CatalogImportRow => ({ line, name, state: 'invalid', reason })
    const duplicate = (reason: string): CatalogImportRow => ({ line, name, state: 'duplicate', reason })

    if (!normalizeClientName(name)) return invalid('Nom requis.')
    if (kind === 'clients') {
      const input: ClientInput = {
        name, phone: get('phone'), whatsappPhone: get('whatsappPhone'),
        email: get('email'), address: get('address'), nif: get('nif'),
      }
      if (input.email && !isValidEmail(input.email)) return invalid('Adresse email invalide.')
      if (input.whatsappPhone && !whatsappNumber(input.whatsappPhone)) return invalid('Numéro WhatsApp invalide.')
      const phone = normalizeClientPhone(input.phone)
      const key = normalizeClientName(name)
      const match = (phone ? clientsByPhone.get(phone) : undefined) ?? clientsByName.get(key)
      if (match) return duplicate(`Client déjà présent : ${match}.`)
      if (phone) clientsByPhone.set(phone, name)
      clientsByName.set(key, name)
      return { line, name, state: 'ready', kind, input }
    }

    const unitPrice = price(get('unitPrice'))
    if (!(unitPrice > 0 && unitPrice <= 999_999_999_999.99)) {
      return invalid('Prix unitaire invalide. Saisissez un montant positif en FCFA.')
    }
    const key = normalizeClientName(name)
    if (knownProducts.has(key)) return duplicate('Produit déjà présent avec ce nom.')
    knownProducts.add(key)
    return { line, name, state: 'ready', kind, input: { name, unitPrice, description: get('description') || undefined, unit: get('unit') || undefined } }
  })
}

export async function previewCatalogImport(kind: CatalogKind, table: ImportTable) {
  return planCatalogImport(kind, table,
    kind === 'clients' ? await db.clients.toArray() : [],
    kind === 'products' ? await db.products.toArray() : [])
}

export async function commitCatalogImport(kind: CatalogKind, table: ImportTable, preview: CatalogImportRow[]) {
  const header = findHeader(kind, table)
  if (!header) throw new Error('En-têtes introuvables.')
  const selected = new Set(preview.filter(row => row.state === 'ready').map(row => row.line))
  const toImport = {
    ...table,
    rows: [table.rows[header.index], ...table.rows.slice(header.index + 1).filter(row => selected.has(row.line))],
  }
  return db.transaction('rw', kind === 'clients' ? db.clients : db.products, async () => {
    // Rejoue le contrôle dans la transaction : un autre onglet a pu créer une fiche entre-temps.
    const plan = await previewCatalogImport(kind, toImport)
    const ready = plan.filter(row => row.state === 'ready')
    if (kind === 'clients') {
      const clients = ready.flatMap(row => row.kind === 'clients' ? [buildNewClient(row.input)] : [])
      if (clients.length) await db.clients.bulkAdd(clients)
    } else {
      const now = new Date().toISOString()
      const products = ready.flatMap((row): Product[] => row.kind === 'products'
        ? [{ ...row.input, id: uuid(), createdAt: now, syncStatus: 'pending' }]
        : [])
      if (products.length) await db.products.bulkAdd(products)
    }
    const byLine = new Map(plan.map(row => [row.line, row]))
    return preview.map(row => byLine.get(row.line) ?? row)
  })
}
