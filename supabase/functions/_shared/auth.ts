import { createClient } from 'npm:@supabase/supabase-js@2'
import type { SupabaseClient, User } from 'npm:@supabase/supabase-js@2'
import { HttpError } from './http.ts'
import {
  logSecurityEvent,
  recordSecurityEvent,
  sendSecurityAlert,
} from './security.ts'

/** Profil de l'appelant, lu avec la clé service_role. */
export type CallerProfile = {
  role: string | null
  disabled: boolean | null
  full_name: string | null
  email: string | null
}

export type AdminContext = {
  user: User
  admin: SupabaseClient
}

export type StaffContext = AdminContext & {
  caller: SupabaseClient
  profile: CallerProfile
}

type Access = 'staff' | 'admin' | 'superadmin'

function hasVerifiedSecondFactor(authorization: string): boolean {
  try {
    const payload = authorization.replace(/^Bearer\s+/i, '').split('.')[1]
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return claims.aal === 'aal2'
  } catch {
    return false
  }
}

function allows(profile: CallerProfile, access: Access): boolean {
  if (profile.disabled === true) return false
  if (access === 'staff') {
    return (
      profile.role === 'secretary' ||
      profile.role === 'admin' ||
      profile.role === 'superadmin'
    )
  }
  if (access === 'admin') {
    return profile.role === 'admin' || profile.role === 'superadmin'
  }
  return profile.role === 'superadmin'
}

/**
 * Vérifie le JWT de l'appelant puis son profil avec la clé service_role.
 * Le JWT seul ne suffit pas : un compte désactivé doit perdre ses droits
 * immédiatement, même si son access token n'a pas encore expiré.
 */
async function requireAccess(
  req: Request,
  access: Access,
  forbiddenMessage: string,
): Promise<StaffContext> {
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
    .select('role, disabled, full_name, email, must_change_password, password_was_reset')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    throw new HttpError(500, 'Impossible de vérifier le profil.')
  }

  if (profile?.password_was_reset) {
    const { data: valid, error } = await caller.rpc('has_current_profile_session')
    if (error || valid !== true) throw new HttpError(401, 'Session révoquée. Reconnectez-vous.')
  }

  if (profile?.must_change_password) {
    throw new HttpError(403, 'Changez votre mot de passe temporaire pour continuer.')
  }

  const callerProfile: CallerProfile = {
    role: profile?.role ?? null,
    disabled: profile?.disabled ?? null,
    full_name: profile?.full_name ?? null,
    email: profile?.email ?? null,
  }

  if (!profile || !allows(callerProfile, access)) {
    if (profile) {
      // Accès authentifié mais insuffisant : on garde une trace et on alerte
      // les administrateurs. Le nom de la fonction est le dernier segment de
      // l'URL Supabase (`/functions/v1/<nom>`).
      let functionName = 'inconnue'
      try {
        functionName =
          new URL(req.url).pathname.split('/').filter(Boolean).pop() ??
          'inconnue'
      } catch {
        // URL de test ou proxy : le nom reste générique.
      }

      const event = {
        type:
          access === 'staff'
            ? ('forbidden_staff_function' as const)
            : ('forbidden_admin_function' as const),
        severity: 'warning' as const,
        actorId: user.id,
        actorEmail: user.email,
        subject: functionName,
        details: {
          access,
          role: callerProfile.role,
          disabled: callerProfile.disabled === true,
          function: functionName,
        },
      }

      logSecurityEvent(event, 'denied')
      try {
        await recordSecurityEvent(admin, event)
        await sendSecurityAlert(admin, event)
      } catch (error) {
        console.error(
          'security_alert_forbidden_failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }
    throw new HttpError(403, forbiddenMessage)
  }

  // Le service Auth a déjà validé le JWT présenté à getUser.
  if (access !== 'staff' && !hasVerifiedSecondFactor(authorization)) {
    throw new HttpError(403, 'Vérifiez votre second facteur pour continuer.')
  }

  return { user, caller, admin, profile: callerProfile }
}

export function requireSuperadmin(req: Request): Promise<StaffContext> {
  return requireAccess(req, 'superadmin', 'Accès réservé aux superadmins.')
}

export function requireAdmin(req: Request): Promise<StaffContext> {
  return requireAccess(req, 'admin', 'Accès réservé aux administrateurs.')
}

/** Tout compte actif : secrétaire, administrateur ou superadmin. */
export function requireActiveStaff(req: Request): Promise<StaffContext> {
  return requireAccess(req, 'staff', 'Accès réservé au personnel actif.')
}
