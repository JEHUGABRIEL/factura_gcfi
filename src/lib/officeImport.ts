import { unzipSync } from 'fflate'
import type { ImportRow, ImportTable } from './importTables'

const textDecoder = new TextDecoder()
const descendants = (node: Document | Element, name: string) =>
  Array.from(node.getElementsByTagNameNS('*', name))
const children = (node: Element, name: string) =>
  Array.from(node.children).filter(element => element.localName === name)
const textRuns = (node: Element) =>
  descendants(node, 't').filter(element => element.parentElement?.localName !== 'rPh')
    .map(element => element.textContent ?? '').join('')

function xml(bytes: Uint8Array | undefined): Document {
  if (!bytes) throw new Error('Le fichier Office est incomplet.')
  const content = textDecoder.decode(bytes)
  if (/<!DOCTYPE|<!ENTITY/i.test(content)) throw new Error('Le fichier Office contient du XML non pris en charge.')
  const document = new DOMParser().parseFromString(content, 'application/xml')
  if (descendants(document, 'parsererror').length) throw new Error('Le fichier Office est illisible.')
  return document
}

function worksheetRows(document: Document, strings: string[], maxRows: number, maxColumns: number): ImportRow[] {
  const result: ImportRow[] = []
  descendants(document, 'row').forEach((row, index) => {
    const cells: string[] = []
    for (const cell of children(row, 'c')) {
      const type = cell.getAttribute('t')
      const inline = children(cell, 'is')[0]
      const value = children(cell, 'v')[0]?.textContent ?? ''
      const text = type === 's' ? (value === '' ? '' : strings[Number(value)] ?? '')
        : type === 'inlineStr' && inline ? textRuns(inline) : type === 'e' ? '' : value
      const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
      const column = letters ? [...letters].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1 : cells.length
      if (column >= maxColumns) {
        if (text.trim()) throw new Error('La feuille contient trop de colonnes.')
        continue
      }
      cells[column] = text.trim()
    }
    if (cells.some(Boolean)) {
      result.push({ line: Number(row.getAttribute('r')) || index + 1, cells })
      if (result.length > maxRows + 1) throw new Error(`Limite : ${maxRows} lignes par tableau.`)
    }
  })
  return result
}

function excelTables(files: Record<string, Uint8Array>, maxRows: number, maxColumns: number): ImportTable[] {
  const workbook = xml(files['xl/workbook.xml'])
  const relations = descendants(xml(files['xl/_rels/workbook.xml.rels']), 'Relationship')
  const targets = new Map(relations.filter(rel => rel.getAttribute('TargetMode') !== 'External').map(rel =>
    [rel.getAttribute('Id'), rel.getAttribute('Target')]))
  const shared = files['xl/sharedStrings.xml']
  const strings = shared ? descendants(xml(shared), 'si').map(textRuns) : []
  return descendants(workbook, 'sheet').flatMap((sheet, index) => {
    if (sheet.getAttribute('state') === 'hidden' || sheet.getAttribute('state') === 'veryHidden') return []
    const id = Array.from(sheet.attributes).find(attribute => attribute.localName === 'id')?.value ?? ''
    const target = targets.get(id)
    if (!target) return []
    const path = new URL(target, 'https://factura.invalid/xl/workbook.xml')
    const bytes = path.origin === 'https://factura.invalid' ? files[path.pathname.slice(1)] : undefined
    if (!bytes) return []
    return [{ name: sheet.getAttribute('name') || `Feuille ${index + 1}`, rows: worksheetRows(xml(bytes), strings, maxRows, maxColumns) }]
  })
}

function wordTables(document: Document, maxRows: number, maxColumns: number): ImportTable[] {
  return descendants(document, 'tbl')
    .filter(table => {
      for (let parent = table.parentElement; parent; parent = parent.parentElement) {
        if (parent.localName === 'tbl') return false
      }
      return true
    })
    .map((table, index) => {
      const rows = children(table, 'tr').flatMap((row, rowIndex) => {
        const cells = children(row, 'tc').flatMap(cell => {
          const properties = children(cell, 'tcPr')[0]
          const span = properties && children(properties, 'gridSpan')[0]
          const count = span ? Number(Array.from(span.attributes).find(attribute => attribute.localName === 'val')?.value) || 1 : 1
          if (!Number.isInteger(count) || count < 1 || count > maxColumns) throw new Error('Cellules fusionnées non prises en charge.')
          const content = children(cell, 'p').map(textRuns).join('\n').trim()
          return [content, ...Array<string>(count - 1).fill('')]
        })
        if (cells.length > maxColumns) throw new Error('Le tableau Word contient trop de colonnes.')
        return cells.some(Boolean) ? [{ line: rowIndex + 1, cells }] : []
      })
      if (rows.length > maxRows + 1) throw new Error(`Limite : ${maxRows} lignes par tableau.`)
      return { name: `Tableau ${index + 1}`, rows }
    })
}

export function readOfficeTables(bytes: Uint8Array, extension: 'xlsx' | 'docx', maxRows: number, maxColumns: number): ImportTable[] {
  let extractedSize = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, {
      filter(entry) {
        const allowed = extension === 'docx' ? entry.name === 'word/document.xml'
          : /^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(entry.name)
        if (!allowed) return false
        extractedSize += entry.originalSize
        if (extractedSize > 16 * 1024 * 1024) throw new Error('Le contenu du fichier Office est trop volumineux.')
        return true
      },
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'Le contenu du fichier Office est trop volumineux.') throw error
    throw new Error('Impossible d’ouvrir le fichier Office. Vérifiez son format et son contenu.', { cause: error })
  }
  return extension === 'xlsx' ? excelTables(files, maxRows, maxColumns)
    : wordTables(xml(files['word/document.xml']), maxRows, maxColumns)
}
