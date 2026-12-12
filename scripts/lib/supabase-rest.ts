/**
 * Accès REST minimal à Supabase pour les scripts d'administration (ticket 76).
 *
 * Deux modes d'authentification :
 * - `SUPABASE_SERVICE_ROLE_KEY` : accès complet, recommandé pour la purge ;
 * - `SUPABASE_ANON_KEY` + `ADMIN_EMAIL` + `ADMIN_PASSWORD` : session d'un
 *   administrateur, soumise aux policies RLS (suffisant pour lire et pour
 *   réaffecter des factures).
 *
 * Les variables `VITE_*` de `.env.local` sont acceptées en repli : les scripts
 * npm chargent ce fichier avec `--env-file-if-exists`.
 */
export type RestConfig = {
  url: string
  apikey: string
  token: string
}

function env(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name]?.trim()
    if (value) return value
  }
  return undefined
}

export async function resolveRest(): Promise<RestConfig> {
  const url = env('SUPABASE_URL', 'VITE_SUPABASE_URL')?.replace(/\/+$/, '')
  if (!url) {
    throw new Error(
      'SUPABASE_URL (ou VITE_SUPABASE_URL) manquant : renseignez .env.local.',
    )
  }

  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
  if (serviceKey) return { url, apikey: serviceKey, token: serviceKey }

  const anonKey = env('SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY')
  const email = env('ADMIN_EMAIL')
  const password = env('ADMIN_PASSWORD')
  if (!anonKey || !email || !password) {
    throw new Error(
      'Identifiants manquants : SUPABASE_SERVICE_ROLE_KEY, ou SUPABASE_ANON_KEY + ADMIN_EMAIL + ADMIN_PASSWORD.',
    )
  }

  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!response.ok) {
    throw new Error(`Connexion administrateur refusée (${response.status}).`)
  }

  const data = (await response.json()) as { access_token?: string }
  if (!data.access_token) {
    throw new Error('Réponse de connexion sans jeton d’accès.')
  }
  return { url, apikey: anonKey, token: data.access_token }
}

function headers(
  config: RestConfig,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    apikey: config.apikey,
    Authorization: `Bearer ${config.token}`,
    'Content-Type': 'application/json',
    ...extra,
  }
}

const PAGE_SIZE = 1000

/** Lit toutes les lignes d'une table, page par page (limite PostgREST). */
export async function selectAll<T>(
  config: RestConfig,
  table: string,
  query: string,
): Promise<T[]> {
  const rows: T[] = []

  for (let from = 0; ; from += PAGE_SIZE) {
    const response = await fetch(`${config.url}/rest/v1/${table}?${query}`, {
      headers: headers(config, {
        Range: `${from}-${from + PAGE_SIZE - 1}`,
        'Range-Unit': 'items',
      }),
    })
    if (!response.ok) {
      throw new Error(
        `Lecture de ${table} impossible (${response.status}) : ${await response.text()}`,
      )
    }

    const page = (await response.json()) as T[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
  }

  return rows
}

/** Met à jour les lignes correspondant au filtre et renvoie leur nombre. */
export async function patch(
  config: RestConfig,
  table: string,
  filter: string,
  body: Record<string, unknown>,
): Promise<number> {
  const response = await fetch(`${config.url}/rest/v1/${table}?${filter}`, {
    method: 'PATCH',
    headers: headers(config, { Prefer: 'return=representation' }),
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    throw new Error(
      `Écriture dans ${table} impossible (${response.status}) : ${await response.text()}`,
    )
  }

  const rows = (await response.json()) as unknown[]
  return rows.length
}
