/**
 * `npm run verify:pdf` — rend la facture de contrôle (scripts/verify-pdf.tsx)
 * et vérifie que chaque champ attendu se retrouve dans le texte du PDF.
 *
 * Sert au ticket 36 : après injection des vraies données dans
 * `src/config/company.ts`, la commande doit afficher uniquement des OK, aucune
 * valeur provisoire et un logo définitif. Le PDF produit reste dans
 * `.verify/controle.pdf` pour un contrôle à l'œil.
 *
 * Deux niveaux :
 *   npm run verify:pdf              champs manquants = échec (utilisé en CI),
 *                                   valeurs provisoires = avertissement
 *   npm run verify:pdf -- --strict  valeurs provisoires et logo provisoire
 *                                   = échec (à lancer après injection)
 */
const strict = process.argv.includes('--strict')
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'

const require = createRequire(import.meta.url)
const root = process.cwd()
const publicDir = path.join(root, 'public')

/** Sert `public/` le temps du rendu : react-pdf récupère le logo par HTTP. */
const fileServer = http.createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    .replace(/^\/+/, '')
  const file = path.join(publicDir, rel)
  if (!file.startsWith(publicDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404
    res.end('not found')
    return
  }
  res.setHeader('content-type', file.endsWith('.svg') ? 'image/svg+xml' : 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})

await new Promise((resolve) => fileServer.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${fileServer.address().port}/`
globalThis.window = { location: { href: origin } }

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})

let exitCode = 0

try {
  const mod = await vite.ssrLoadModule('/scripts/verify-pdf.tsx')
  const pdf = await mod.renderControlPdf()

  fs.mkdirSync(path.join(root, '.verify'), { recursive: true })
  const outFile = path.join(root, '.verify', 'controle.pdf')
  fs.writeFileSync(outFile, pdf)

  // pdfjs exige une URL avec barre oblique finale (pas un chemin Windows).
  const standardFontDataUrl = `${pathToFileURL(
    path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'standard_fonts'),
  ).href}/`
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: false,
    standardFontDataUrl,
  })
  const doc = await loadingTask.promise

  const pageTexts = []
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber)
    const content = await page.getTextContent()
    pageTexts.push(content.items.map((item) => item.str).join(' '))
  }

  // Comparaison sans aucun espace : pdfjs découpe « 87 500 » et « FCFA ».
  const flat = pageTexts.join(' ').replace(/\s+/g, '').toLowerCase()
  const invoice = mod.controlInvoice

  console.log(
    `Document de contrôle ${invoice.number} — ${invoice.lines.length} lignes, ` +
      `${invoice.documentType === 'proforma' ? 'PROFORMA' : 'FACTURE'}`,
  )
  console.log(
    `${doc.numPages} page(s), ${(pdf.length / 1024).toFixed(1)} ko → ${path.relative(root, outFile)}\n`,
  )

  const fields = mod.expectedFields()
  let missing = 0
  let section = ''

  for (const field of fields) {
    if (field.section !== section) {
      section = field.section
      console.log(section)
    }
    const needle = String(field.value).replace(/\s+/g, '').toLowerCase()
    const found = needle.length > 0 && flat.includes(needle)
    if (!found) missing += 1
    console.log(`  ${found ? 'OK     ' : 'MANQUE '} ${field.label} : ${field.value}`)
  }

  console.log(`\nChamps : ${fields.length - missing}/${fields.length} trouvés`)
  if (missing) exitCode = 1

  // La facture de contrôle est envoyée : le filigrane des brouillons ne doit
  // pas apparaître (ticket 85).
  const watermark = flat.includes('brouillon')
  console.log(
    `\nFiligrane « BROUILLON » : ${watermark ? 'PRÉSENT (inattendu)' : 'absent'}`,
  )
  if (watermark) exitCode = 1

  // Même facture en brouillon : le filigrane doit y être imprimé.
  const draftBytes = new Uint8Array(await mod.renderDraftControlPdf())
  fs.writeFileSync(path.join(root, '.verify', 'controle-brouillon.pdf'), draftBytes)
  const draftTask = pdfjs.getDocument({
    data: draftBytes,
    useSystemFonts: false,
    standardFontDataUrl,
  })
  const draftDoc = await draftTask.promise
  let draftText = ''
  for (let pageNumber = 1; pageNumber <= draftDoc.numPages; pageNumber += 1) {
    const page = await draftDoc.getPage(pageNumber)
    const content = await page.getTextContent()
    draftText += content.items.map((item) => item.str).join(' ') + ' '
  }
  await draftTask.destroy()
  const draftWatermark = draftText.replace(/\s+/g, '').toLowerCase().includes('brouillon')
  console.log(
    `Filigrane du brouillon : ${draftWatermark ? 'présent' : 'ABSENT (inattendu)'}`,
  )
  if (!draftWatermark) exitCode = 1

  const placeholders = mod.placeholderValues()
  console.log(
    `\nValeurs provisoires : ${placeholders.length}` +
      (placeholders.length && !strict ? ' (avertissement seul, --strict pour échouer)' : ''),
  )
  for (const placeholder of placeholders) {
    console.log(`  company.${placeholder.field} = ${placeholder.value}`)
  }
  if (placeholders.length && strict) exitCode = 1

  const logoSvg = fs.readFileSync(path.join(publicDir, 'logo.svg'), 'utf8')
  const hasDrawing = /<(?:path|circle|ellipse|line|polygon|polyline|g|text)\b/.test(logoSvg)
  const rects = (logoSvg.match(/<rect\b/g) ?? []).length
  console.log(
    `\nLogo : ${hasDrawing || rects > 1 ? 'définitif' : 'provisoire (rectangle uni sans dessin)'}` +
      ` — public/logo.svg, ${logoSvg.length} octets`,
  )
  if (!hasDrawing && rects <= 1 && strict) exitCode = 1

  await loadingTask.destroy()
} catch (error) {
  console.error('Échec de la vérification :', error)
  exitCode = 1
} finally {
  await vite.close()
  await new Promise((resolve) => fileServer.close(resolve))
}

if (exitCode !== 0) {
  console.log(
    strict
      ? '\n→ injection incomplète : compléter src/config/company.ts et/ou public/logo.svg puis npm run icons.'
      : '\n→ des champs sont absents du PDF : vérifier le gabarit partagé invoice-pdf.ts.',
  )
}
process.exitCode = exitCode
