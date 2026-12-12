/**
 * Génère les icônes PNG du manifest PWA à partir de public/logo.svg.
 * Usage : npm run icons (après `npm install -D sharp`).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'public', 'logo.svg')
const sizes = [192, 512]

for (const size of sizes) {
  const target = path.join(root, 'public', `pwa-${size}.png`)

  // `contain` + fond blanc : le viewBox de logo.svg est recadré sur le dessin
  // (329 × 460), un `cover` rognerait le haut et le bas du monogramme. La marge
  // de 8 % évite que l'encre touche les bords de l'icône.
  const inner = Math.round(size * 0.84)
  const pad = Math.round((size - inner) / 2)

  await sharp(source)
    .resize(inner, inner, { fit: 'contain', background: '#ffffff' })
    .extend({
      top: pad,
      bottom: size - inner - pad,
      left: pad,
      right: size - inner - pad,
      background: '#ffffff',
    })
    .png({ compressionLevel: 9 })
    .toFile(target)

  console.log(`✓ public/pwa-${size}.png (${size}×${size})`)
}

console.log(`${sizes.length} icônes générées depuis public/logo.svg.`)
