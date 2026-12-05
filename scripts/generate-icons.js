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

  await sharp(source)
    .resize(size, size, { fit: 'cover' })
    .png({ compressionLevel: 9 })
    .toFile(target)

  console.log(`✓ public/pwa-${size}.png (${size}×${size})`)
}

console.log(`${sizes.length} icônes générées depuis public/logo.svg.`)
