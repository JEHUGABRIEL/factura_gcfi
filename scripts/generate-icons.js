/**
 * Décline l’icône d’installation de Factura pour le bureau, Android et iOS.
 * Usage : npm run icons (après `npm install -D sharp`).
 */
import path from 'node:path'
import { copyFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'public', 'favicon.svg')
const icons = [
  { file: 'pwa-install-192.png', size: 192, rounded: true },
  { file: 'pwa-install-512.png', size: 512, rounded: true },
  { file: 'pwa-install-maskable-512.png', size: 512, rounded: false },
  { file: 'apple-touch-icon.png', size: 180, rounded: false },
]

for (const { file, size, rounded } of icons) {
  const icon = sharp(source).resize(size, size)
  if (rounded) {
    const radius = Math.round(size * 0.22)
    const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="white"/></svg>`
    icon.composite([{ input: Buffer.from(mask), blend: 'dest-in' }])
  } else {
    // Android et iOS appliquent leur propre découpe sur un fond opaque.
    icon.removeAlpha()
  }
  await icon.png({ compressionLevel: 9 }).toFile(path.join(root, 'public', file))

  console.log(`✓ public/${file} (${size}×${size})`)
}

// Les anciennes installations et notifications pointent encore vers ces noms.
for (const size of [192, 512]) {
  await copyFile(path.join(root, 'public', `pwa-install-${size}.png`), path.join(root, 'public', `pwa-${size}.png`))
}
