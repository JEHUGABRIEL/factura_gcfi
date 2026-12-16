import { requireActiveStaff, requireAdmin } from '../_shared/auth.ts'
import type { StaffContext } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import {
  helpGuide,
  helpTopicIds,
  isHelpDataQuery,
  isHelpTopic,
  sanitizeHelpQuestion,
} from '../_shared/factura-help.ts'
import type { HelpTopic } from '../_shared/factura-help.ts'
import { logSecurityEvent, recordSecurityEvent } from '../_shared/security.ts'
import { answerDataQuery } from './data.ts'

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'

function guideContext(): string {
  return helpTopicIds
    .map((id) => {
      const article = helpGuide[id]
      return `[${id}] ${article.title}\n${article.steps.map((step) => `- ${step}`).join('\n')}`
    })
    .join('\n\n')
}

async function explainHelp(input: { topic?: HelpTopic; question?: string }): Promise<string> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) throw new HttpError(503, 'Gemini est indisponible.')

  const { topic, question } = input
  const guidance = topic
    ? `Sujet reconnu : ${topic} — ${helpGuide[topic].title}. Base ta réponse sur cette procédure.`
    : 'Choisis dans le guide la procédure qui répond le mieux à la question. Si aucune ne correspond, dis poliment que tu ne connais pas ce sujet et propose de choisir un sujet dans la liste.'

  const prompt = [
    'Tu es Aide Factura, l’assistant de l’application de facturation Factura GCFI-Telecom.',
    'Réponds uniquement en français, en texte simple, en trois phrases courtes au maximum, avec uniquement les informations du guide ci-dessous.',
    'Conserve les noms exacts des boutons et les restrictions de rôle. Ne demande jamais de données personnelles (nom, téléphone, email, numéro de facture).',
    guidance,
    question ? `Question de l’utilisateur (nettoyée) : ${question}` : '',
    '',
    'Guide :',
    guideContext(),
  ].filter(Boolean).join('\n')

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: 512,
          responseMimeType: 'text/plain',
          thinkingConfig: { thinkingLevel: 'MINIMAL' },
        },
      }),
    })
    if (response.ok) {
      const result = await response.json()
      const candidate = result.candidates?.[0]
      const parts = candidate?.content?.parts
      const text = Array.isArray(parts)
        ? parts
          .filter((part) => !part?.thought && typeof part?.text === 'string')
          .map((part) => part.text)
          .join('')
          .trim()
        : ''
      if (candidate?.finishReason === 'STOP' && text && text.length <= 1500) return text
    }
  } catch {
    // Une indisponibilité du fournisseur déclenche la lecture du guide local.
  }
  throw new HttpError(503, 'Gemini est indisponible.')
}

async function logHelpRequest(
  ctx: StaffContext,
  input: { mode: 'guide' | 'data'; subject: string; details: Record<string, unknown> },
): Promise<void> {
  const event = {
    type: 'help_requested' as const,
    severity: 'info' as const,
    actorId: ctx.user.id,
    actorEmail: ctx.user.email ?? ctx.profile.email,
    subject: input.subject,
    details: { mode: input.mode, ...input.details },
  }
  logSecurityEvent(event, 'success')
  try {
    await recordSecurityEvent(ctx.admin, event)
  } catch (error) {
    console.error(
      'help_security_event_failed:',
      error instanceof Error ? error.message : error,
    )
  }
}

export async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405)

  try {
    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, 'Demande d’aide invalide.')
    }
    const input = body as Record<string, unknown>
    const keys = Object.keys(input)

    if ('data' in input) {
      if (keys.length !== 1 || !isHelpDataQuery(input.data)) {
        throw new HttpError(400, 'Question sur les données invalide.')
      }
      const query = input.data
      // Les approbations en attente sont réservées aux administrateurs et
      // exigent un second facteur validé (AAL2), comme la page /approvals.
      const ctx = query.kind === 'pending-approvals'
        ? await requireAdmin(req)
        : await requireActiveStaff(req)
      await logHelpRequest(ctx, {
        mode: 'data',
        subject: query.kind,
        details: { data_kind: query.kind, provider: 'factura' },
      })
      return json({ answer: await answerDataQuery(ctx, query) })
    }

    const allowedKeys = new Set(['topic', 'question'])
    if (keys.some((key) => !allowedKeys.has(key)) || keys.length === 0) {
      throw new HttpError(400, 'Sujet d’aide invalide.')
    }

    let topic: HelpTopic | undefined
    if ('topic' in input) {
      if (!isHelpTopic(input.topic)) throw new HttpError(400, 'Sujet d’aide invalide.')
      topic = input.topic
    }

    let question: string | undefined
    if ('question' in input) {
      if (typeof input.question !== 'string') {
        throw new HttpError(400, 'Question d’aide invalide.')
      }
      question = sanitizeHelpQuestion(input.question)
      if (!question) throw new HttpError(400, 'Question d’aide invalide.')
    }

    if (!topic && !question) throw new HttpError(400, 'Sujet d’aide invalide.')

    const ctx = await requireActiveStaff(req)
    await logHelpRequest(ctx, {
      mode: 'guide',
      subject: topic ?? 'question-libre',
      details: {
        topic: topic ?? null,
        question_transmise: Boolean(question),
        provider: 'gemini',
      },
    })
    return json({ answer: await explainHelp({ topic, question }) })
  } catch (error) {
    return errorResponse(error)
  }
}
