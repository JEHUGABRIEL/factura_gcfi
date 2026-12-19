export type ImportRow = { line: number; cells: string[] }
export type ImportTable = { name: string; rows: ImportRow[] }

export const MAX_IMPORT_ROWS = 3000
const maxFileSize = 5 * 1024 * 1024
const maxColumns = 128

function csvDelimiter(text: string): string {
  const counts = new Map([[';', 0], [',', 0], ['\t', 0]])
  let quoted = false
  for (const char of text.trimStart()) {
    if (char === '"') quoted = !quoted
    if (quoted) continue
    if (char === '\r' || char === '\n') break
    if (counts.has(char)) counts.set(char, (counts.get(char) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0]
}

export function parseImportCsv(text: string): ImportRow[] {
  const delimiter = csvDelimiter(text)
  const rows: ImportRow[] = []
  let cells: string[] = []
  let field = ''
  let state: 'plain' | 'quoted' | 'closed' = 'plain'
  let line = 1
  let firstLine = 1

  function endField() {
    cells.push(field.trim())
    if (cells.length > maxColumns) throw new Error('Le CSV contient trop de colonnes.')
    field = ''
    state = 'plain'
  }

  function endRow() {
    endField()
    if (cells.some(Boolean)) rows.push({ line: firstLine, cells })
    if (rows.length > MAX_IMPORT_ROWS + 1) throw new Error(`Limite : ${MAX_IMPORT_ROWS} lignes par fichier.`)
    cells = []
  }

  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (state === 'quoted') {
      if (char === '"' && text[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') state = 'closed'
      else {
        field += char
        if (char === '\n' || (char === '\r' && text[index + 1] !== '\n')) line++
      }
    } else if (char === delimiter) endField()
    else if (char === '\r' || char === '\n') {
      endRow()
      if (char === '\r' && text[index + 1] === '\n') index++
      firstLine = ++line
    } else if (char === '"' && state === 'plain' && !field.trim()) {
      field = ''
      state = 'quoted'
    } else if (state === 'closed') {
      if (char !== ' ') throw new Error(`CSV invalide à la ligne ${line}.`)
    } else if (char === '"') throw new Error(`Guillemet inattendu à la ligne ${line}.`)
    else field += char
  }
  if (state === 'quoted') throw new Error(`Guillemet non fermé à la ligne ${firstLine}.`)
  endRow()
  return rows
}

export async function readImportTables(file: File): Promise<ImportTable[]> {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (file.size === 0 || file.size > maxFileSize) throw new Error('Choisissez un fichier non vide de 5 Mo maximum.')
  if (extension === 'csv') {
    const bytes = await file.arrayBuffer()
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
    catch { text = new TextDecoder('windows-1252').decode(bytes) }
    return [{ name: file.name, rows: parseImportCsv(text) }]
  }
  if (extension === 'xlsx' || extension === 'docx') {
    const { readOfficeTables } = await import('./officeImport')
    return readOfficeTables(new Uint8Array(await file.arrayBuffer()), extension, MAX_IMPORT_ROWS, maxColumns)
  }
  throw new Error('Formats acceptés : CSV, Excel (.xlsx) et Word (.docx).')
}
