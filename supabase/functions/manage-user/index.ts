import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { generateTemporaryPassword } from '../_shared/temporary-password.ts'
import { requireAdmin, requireSuperadmin } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import {
  logSecurityEvent,
  recordSecurityEvent,
} from '../_shared/security.ts'

type ManageUserBody = {
  action?: unknown
  userId?: unknown
  role?: unknown
  disabled?: unknown
}

type UserRole = 'secretary' | 'admin' | 'superadmin'

const ROLES: readonly UserRole[] = ['secretary', 'admin', 'superadmin']
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

async function countActiveSuperadmins(
  admin: SupabaseClient,
): Promise<number> {
  const { count, error } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'superadmin')
    .eq('disabled', false)

  if (error) {
    throw new HttpError(
      500,
      `Vérification des superadmins impossible : ${error.message}`,
    )
  }

  return count ?? 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') {
    return json({ error: 'Méthode non autorisée.' }, 405)
  }

  try {
    const body = (await req.json().catch(() => null)) as ManageUserBody | null

    if (!body) {
      throw new HttpError(400, 'Corps de requête JSON invalide.')
    }

    const resettingPassword = body.action === 'reset_password'
    const { admin, user, profile } = resettingPassword
      ? await requireAdmin(req)
      : await requireSuperadmin(req)
    const userId = typeof body.userId === 'string' ? body.userId.trim() : ''
    if (!UUID_PATTERN.test(userId)) {
      throw new HttpError(400, 'Identifiant utilisateur invalide.')
    }

    const { data: target, error: targetError } = await admin
      .from('profiles')
      .select('id, role, disabled, email')
      .eq('id', userId)
      .maybeSingle()

    if (targetError) {
      throw new HttpError(
        500,
        `Profil introuvable : ${targetError.message}`,
      )
    }
    if (!target) {
      throw new HttpError(404, 'Utilisateur introuvable.')
    }

    if (resettingPassword) {
      if (
        user.id === userId || target.disabled ||
        !(target.role === 'secretary' || (profile.role === 'superadmin' && target.role === 'admin'))
      ) {
        throw new HttpError(403, 'Vous ne pouvez pas réinitialiser ce compte.')
      }

      const temporaryPassword = generateTemporaryPassword()
      const { error } = await admin.auth.admin.updateUserById(userId, {
        password: temporaryPassword,
        app_metadata: {
          factura_password_reset: { id: crypto.randomUUID(), actor_id: user.id },
        },
      })
      if (error) throw new HttpError(500, 'Réinitialisation du mot de passe impossible.')

      const event = {
        type: 'user_managed' as const,
        severity: 'info' as const,
        actorId: user.id,
        actorEmail: user.email,
        subject: userId,
        details: { action: 'reset_password' },
      }
      logSecurityEvent(event)
      try {
        await recordSecurityEvent(admin, event)
      } catch {
        console.error('security_event_password_reset_failed')
      }

      const response = json({ email: target.email, temporaryPassword })
      response.headers.set('Cache-Control', 'no-store')
      return response
    }

    if (body.action === 'set_role') {
      if (!isUserRole(body.role)) {
        throw new HttpError(400, 'Rôle invalide.')
      }

      if (user.id === userId || target.role === 'superadmin' || body.role === 'superadmin') {
        throw new HttpError(403, 'Vous ne pouvez pas attribuer ce rôle à cet utilisateur.')
      }

      const { data: updated, error: updateError } = await admin
        .from('profiles')
        .update({ role: body.role })
        .eq('id', userId)
        .eq('role', target.role)
        .select('id')
        .maybeSingle()

      if (!updateError && !updated) {
        throw new HttpError(409, 'Le rôle a changé. Actualisez la liste des utilisateurs.')
      }

      if (updateError) {
        throw new HttpError(
          500,
          `Rôle non enregistré : ${updateError.message}`,
        )
      }

      const event = {
        type: 'user_managed' as const,
        severity: 'info' as const,
        actorId: user.id,
        actorEmail: user.email,
        subject: userId,
        details: {
          action: 'set_role',
          previousRole: target.role,
          role: body.role,
        },
      }
      logSecurityEvent(event)
      try {
        await recordSecurityEvent(admin, event)
      } catch (error) {
        console.error(
          'security_event_user_managed_failed:',
          error instanceof Error ? error.message : error,
        )
      }

      return json({ ok: true })
    }

    if (body.action === 'set_disabled') {
      if (typeof body.disabled !== 'boolean') {
        throw new HttpError(400, 'Statut de désactivation invalide.')
      }

      const disabled = body.disabled

      if (
        target.role === 'superadmin' &&
        target.disabled !== true &&
        disabled
      ) {
        const activeSuperadmins = await countActiveSuperadmins(admin)
        if (activeSuperadmins <= 1) {
          throw new HttpError(
            409,
            'Impossible de désactiver le dernier superadmin actif.',
          )
        }
      }

      const { error: profileError } = await admin
        .from('profiles')
        .update({ disabled })
        .eq('id', userId)

      if (profileError) {
        throw new HttpError(
          500,
          `Statut non enregistré : ${profileError.message}`,
        )
      }

      const { error: authError } = await admin.auth.admin.updateUserById(
        userId,
        {
          ban_duration: disabled ? '876000h' : 'none',
        },
      )

      if (authError) {
        const previousDisabled = target.disabled === true
        const { error: rollbackError } = await admin
          .from('profiles')
          .update({ disabled: previousDisabled })
          .eq('id', userId)

        if (rollbackError) {
          console.error('Rollback du profil impossible :', rollbackError)
        }

        throw new HttpError(
          500,
          `Mise à jour du compte Auth impossible : ${authError.message}`,
        )
      }

      const event = {
        type: 'user_managed' as const,
        severity: 'info' as const,
        actorId: user.id,
        actorEmail: user.email,
        subject: userId,
        details: {
          action: 'set_disabled',
          previousDisabled: target.disabled === true,
          disabled,
        },
      }
      logSecurityEvent(event)
      try {
        await recordSecurityEvent(admin, event)
      } catch (error) {
        console.error(
          'security_event_user_managed_failed:',
          error instanceof Error ? error.message : error,
        )
      }

      return json({ ok: true })
    }

    throw new HttpError(400, 'Action inconnue.')
  } catch (error) {
    return errorResponse(error)
  }
})
