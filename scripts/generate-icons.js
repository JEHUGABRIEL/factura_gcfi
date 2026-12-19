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
  { file: 'pwa-install-192.png', size: 192 },
  { file: 'pwa-install-512.png', size: 512 },
  { file: 'pwa-install-maskable-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
]

for (const { file, size } of icons) {
  await sharp(source).resize(size, size).png({ compressionLevel: 9 }).toFile(path.join(root, 'public', file))

  console.log(`✓ public/${file} (${size}×${size})`)
}

// Les anciennes installations et notifications pointent encore vers ces noms.
for (const size of [192, 512]) {
  await copyFile(path.join(root, 'public', `pwa-install-${size}.png`), path.join(root, 'public', `pwa-${size}.png`))
}
