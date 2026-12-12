/**
 * Garde-fou d'environnement : le serveur de développement ne doit jamais
 * écrire dans le projet Supabase de production (ticket 69).
 *
 * Le ref du projet est public (il apparaît dans l'URL Supabase). Le figer ici
 * permet de refuser la production même quand `.env.local` contient encore les
 * anciennes clés.
 */
export const PRODUCTION_SUPABASE_PROJECT_REF = 'xrapbhqfnmssnjxlntbw'

const SUPABASE_HOST_PATTERN = /^([a-z0-9]+)\.supabase\.co$/

export function supabaseProjectRef(url: string | undefined): string | null {
  if (!url) return null

  try {
    const hostname = new URL(url).hostname.toLowerCase()
    return SUPABASE_HOST_PATTERN.exec(hostname)?.[1] ?? null
  } catch {
    return null
  }
}

export function isProductionSupabaseUrl(url: string | undefined): boolean {
  return supabaseProjectRef(url) === PRODUCTION_SUPABASE_PROJECT_REF
}

export type SupabaseGuardInput = {
  isDev: boolean
  allowProduction: boolean
  url: string | undefined
}

export function isProductionDatabaseBlocked({
  isDev,
  allowProduction,
  url,
}: SupabaseGuardInput): boolean {
  return isDev && !allowProduction && isProductionSupabaseUrl(url)
}

export const PRODUCTION_DATABASE_BLOCKED_MESSAGE = [
  'Refus de démarrer : VITE_SUPABASE_URL pointe vers le projet Supabase de PRODUCTION en mode développement.',
  'Utilisez le projet factura-rca-dev dans .env.development.local.',
  'Pour un diagnostic exceptionnel, définissez VITE_ALLOW_PRODUCTION_DB_IN_DEV=true.',
].join(' ')
