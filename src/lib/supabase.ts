import { createClient } from '@supabase/supabase-js'
import {
  PRODUCTION_DATABASE_BLOCKED_MESSAGE,
  isProductionDatabaseBlocked,
} from './supabaseEnvironment'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (
  isProductionDatabaseBlocked({
    isDev: import.meta.env.DEV,
    allowProduction:
      import.meta.env.VITE_ALLOW_PRODUCTION_DB_IN_DEV === 'true',
    url: supabaseUrl,
  })
) {
  throw new Error(PRODUCTION_DATABASE_BLOCKED_MESSAGE)
}

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY sont vides : les appels échoueront tant que .env.development.local (ou .env.local) n’est pas renseigné.',
  )
}

// Valeurs de repli : createClient lève une erreur sur une URL/clé vide, ce qui
// empêcherait l'app (et donc /login) de s'afficher avant réception des clés.
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
)
