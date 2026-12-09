import { createClient } from 'npm:@supabase/supabase-js@2'
import type { SupabaseClient, User } from 'npm:@supabase/supabase-js@2'
import { HttpError } from './http.ts'

export type AdminContext = {
  user: User
  admin: SupabaseClient
}

/**
 * Vérifie le JWT de l'appelant puis son profil avec la clé service_role.
 * Le JWT seul ne suffit pas : un compte désactivé doit perdre ses droits
 * immédiatement, même si son access token n'a pas encore expiré.
 */
export async function requireSuperadmin(req: Request): Promise<AdminContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    throw new HttpError(500, 'Configuration Supabase incomplète.')
  }

  const authorization = req.headers.get('Authorization')
  if (!authorization) {
    throw new HttpError(401, 'Authentification requise.')
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const {
    data: { user },
    error: userError,
  } = await caller.auth.getUser()

  if (userError || !user) {
    throw new HttpError(401, 'Session invalide ou expirée.')
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, disabled')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    throw new HttpError(500, 'Impossible de vérifier le profil.')
  }

  if (!profile || profile.role !== 'superadmin' || profile.disabled === true) {
    throw new HttpError(403, 'Accès réservé aux superadmins.')
  }

  return { user, admin }
}
