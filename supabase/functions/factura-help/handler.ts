import { requireActiveStaff } from '../_shared/auth.ts'
import { errorResponse, HttpError, json, preflight } from '../_shared/http.ts'
import { helpGuide, isHelpTopic } from '../_shared/factura-help.ts'
import type { HelpTopic } from '../_shared/factura-help.ts'

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent'

async function explainTopic(topic: HelpTopic): Promise<string> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) throw new HttpError(503, 'Gemini est indisponible.')

  // Seul un extrait fixe du guide est envoyé. Aucun en-tête de la requête
  // entrante, profil, identifiant de facture ou texte libre ne sert au prompt.
  const article = helpGuide[topic]
  const prompt = [
    'Expliquez en français cette procédure de Factura en trois phrases courtes au maximum.',
    'Utilisez uniquement les étapes fournies. Conservez les restrictions de rôle et les noms des boutons.',
    'Répondez en texte simple, sans titre, lien, ni demande de données personnelles.',
    article.title,
    ...article.steps,
  ].join('\n')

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
          .filter(part => !part?.thought && typeof part?.text === 'string')
          .map(part => part.text)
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

export async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405)

  try {
    await requireActiveStaff(req)
    const body = await req.json().catch(() => null)
    if (!isHelpTopic(body?.topic) || Object.keys(body).length !== 1) {
      throw new HttpError(400, 'Sujet d’aide invalide.')
    }
    return json({ answer: await explainTopic(body.topic) })
  } catch (error) {
    return errorResponse(error)
  }
}
