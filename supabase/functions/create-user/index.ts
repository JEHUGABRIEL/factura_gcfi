import { requireSuperadmin } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import {
  logSecurityEvent,
  recordSecurityEvent,
} from '../_shared/security.ts'

type CreateUserBody = {
  email?: unknown
  fullName?: unknown
  role?: unknown
}

type UserRole = 'secretary' | 'admin' | 'superadmin'

const ROLES: readonly UserRole[] = ['secretary', 'admin', 'superadmin']
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWERCASE = 'abcdefghijkmnopqrstuvwxyz'
const DIGITS = '23456789'
const SYMBOLS = '!@#$%'

function randomIndex(max: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max
}

function randomChar(chars: string): string {
  return chars[randomIndex(chars.length)]
}

function generateTemporaryPassword(): string {
  const all = `${UPPERCASE}${LOWERCASE}${DIGITS}${SYMBOLS}`
  const chars = [
    randomChar(UPPERCASE),
    randomChar(LOWERCASE),
    randomChar(DIGITS),
    randomChar(SYMBOLS),
  ]

  while (chars.length < 16) {
    chars.push(randomChar(all))
  }

  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1)
    const current = chars[index]
    chars[index] = chars[swapIndex]
    chars[swapIndex] = current
  }

  return chars.join('')
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') {
    return json({ error: 'Méthode non autorisée.' }, 405)
  }

  try {
    const { admin, user } = await requireSuperadmin(req)
    const body = (await req.json().catch(() => null)) as CreateUserBody | null

    if (!body) {
      throw new HttpError(400, 'Corps de requête JSON invalide.')
    }

    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const fullName =
      typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const role = body.role

    if (!EMAIL_PATTERN.test(email)) {
      throw new HttpError(400, 'Adresse email invalide.')
    }
    if (!fullName) {
      throw new HttpError(400, 'Le nom complet est requis.')
    }
    if (!isUserRole(role)) {
      throw new HttpError(400, 'Rôle invalide.')
    }

    const temporaryPassword = generateTemporaryPassword()
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })

    if (error || !data.user) {
      const message = error?.message ?? 'Création du compte impossible.'
      if (
        error?.code === 'email_exists' ||
        /already|registered|exists/i.test(message)
      ) {
        throw new HttpError(409, 'Un compte existe déjà avec cet email.')
      }
      throw new HttpError(400, message)
    }

    const { error: profileError } = await admin.from('profiles').upsert(
      {
        id: data.user.id,
        email,
        full_name: fullName,
        role,
        disabled: false,
      },
      { onConflict: 'id' },
    )

    if (profileError) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(
        data.user.id,
      )
      if (deleteError) {
        console.error('Rollback du compte impossible :', deleteError)
      }
      throw new HttpError(
        500,
        `Profil non enregistré : ${profileError.message}`,
      )
    }

    const event = {
      type: 'user_created' as const,
      severity: 'info' as const,
      actorId: user.id,
      actorEmail: user.email,
      subject: email,
      details: { role, targetId: data.user.id },
    }
    logSecurityEvent(event)
    try {
      await recordSecurityEvent(admin, event)
    } catch (error) {
      console.error(
        'security_event_user_created_failed:',
        error instanceof Error ? error.message : error,
      )
    }

    return json({ email, temporaryPassword }, 201)
  } catch (error) {
    return errorResponse(error)
  }
})
