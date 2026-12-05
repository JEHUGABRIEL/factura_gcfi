import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[supabase] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY sont vides : les appels échoueront tant que .env.local n’est pas renseigné.',
  )
}

// Valeurs de repli : createClient lève une erreur sur une URL/clé vide, ce qui
// empêcherait l'app (et donc /login) de s'afficher avant réception des clés.
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
)
