import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

type Header = {
  key: string
  value: string
}

type HeaderRule = {
  source: string
  headers: Header[]
}

type Rewrite = {
  source: string
  destination: string
}

type VercelConfig = {
  outputDirectory?: string
  headers?: HeaderRule[]
  rewrites?: Rewrite[]
}

function readRepoFile(path: string): string {
  return readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
}

const config = JSON.parse(readRepoFile('vercel.json')) as VercelConfig
const headers = new Map(
  (config.headers?.[0]?.headers ?? []).map((header) => [
    header.key,
    header.value,
  ]),
)

test('vercel.json : les en-têtes de sécurité sont présents', () => {
  const required: Record<string, string> = {
    'Strict-Transport-Security':
      'max-age=63072000; includeSubDomains; preload',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  }

  for (const [key, value] of Object.entries(required)) {
    assert.equal(headers.get(key), value)
  }
})

test('vercel.json : la CSP couvre les usages de l’application', () => {
  const csp = headers.get('Content-Security-Policy') ?? ''
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self' https://*.supabase.co",
    "font-src 'self' data:",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ]

  for (const directive of directives) {
    assert.ok(csp.includes(directive), `Directive absente : ${directive}`)
  }
})

test('vercel.json : le fallback SPA exclut .env et .git', () => {
  assert.equal(config.outputDirectory, 'dist')
  assert.ok(config.rewrites)
  assert.ok(config.rewrites.every((rewrite) => rewrite.source !== '/(.*)'))

  const spa = config.rewrites.find(
    (rewrite) => rewrite.destination === '/index.html',
  )
  assert.ok(spa)

  const matchesSpa = new RegExp(`^${spa.source}$`)

  assert.equal(matchesSpa.test('/'), true)
  assert.equal(matchesSpa.test('/invoices'), true)
  assert.equal(matchesSpa.test('/assets/index.js'), true)
  assert.equal(matchesSpa.test('/.env'), false)
  assert.equal(matchesSpa.test('/.env.local'), false)
  assert.equal(matchesSpa.test('/.git/HEAD'), false)
})

test('les polices sont servies par l’application, pas par Google', () => {
  const html = readRepoFile('index.html')
  const main = readRepoFile('src/main.tsx')

  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/)
  assert.match(main, /@fontsource-variable\/inter/)
  assert.match(main, /@fontsource-variable\/montserrat/)
})

test('le service worker ne renvoie pas index.html pour .env et .git', () => {
  const viteConfig = readRepoFile('vite.config.ts')

  assert.match(
    viteConfig,
    /navigateFallbackDenylist: \[\/\^\\\/\\\.env\/, \/\^\\\/\\\.git\/\]/,
  )
})
