import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, BookOpen, CircleHelp, LoaderCircle, X } from 'lucide-react'
import { helpGuide } from '../../supabase/functions/_shared/factura-help.ts'
import type { HelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import { helpDestination, recognizeHelpTopic } from '../lib/facturaHelp'
import type { UserRole } from '../lib/roles'
import { supabase } from '../lib/supabase'
import { isTestSessionEnabled } from '../lib/testSession'

type Props = {
  role: UserRole | null
  closeMenu: () => void
}

type Result =
  | { state: 'unknown' }
  | { state: 'loading' | 'guide'; topic: HelpTopic }
  | { state: 'answered'; topic: HelpTopic; text: string }

function exampleForPage(pathname: string) {
  if (pathname === '/users') return 'Comment réinitialiser un mot de passe ?'
  if (pathname === '/security') return 'Comment activer la double authentification ?'
  if (pathname === '/approvals') return 'Comment approuver une facture ?'
  if (pathname.startsWith('/clients')) return 'Comment ajouter un client ?'
  if (pathname === '/products') return 'Comment créer un produit ?'
  if (pathname === '/reminders') return 'Comment configurer un rappel ?'
  if (pathname.startsWith('/invoices/')) return 'Comment soumettre un brouillon ?'
  return 'Comment créer une facture ?'
}

export default function FacturaHelp({ role, closeMenu }: Props) {
  const { pathname } = useLocation()
  const drawer = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const [question, setQuestion] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const topic = result && 'topic' in result ? result.topic : null
  const link = topic && helpDestination(topic, role)
  const loading = result?.state === 'loading'

  useEffect(() => () => request.current?.abort(), [])

  function clearResult() {
    request.current?.abort()
    request.current = null
    setResult(null)
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!question.trim() || loading) return
    const recognized = recognizeHelpTopic(question, pathname)
    if (!recognized) {
      setResult({ state: 'unknown' })
      return
    }
    if (isTestSessionEnabled || !navigator.onLine) {
      setResult({ state: 'guide', topic: recognized })
      return
    }

    const controller = new AbortController()
    request.current = controller
    setResult({ state: 'loading', topic: recognized })
    try {
      const { data, error } = await supabase.functions.invoke<{ answer: string }>('factura-help', {
        body: { topic: recognized },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      })
      if (controller.signal.aborted) return
      if (error || !data?.answer) {
        setResult({ state: 'guide', topic: recognized })
        return
      }
      setResult({ state: 'answered', topic: recognized, text: data.answer })
    } catch {
      if (!controller.signal.aborted) setResult({ state: 'guide', topic: recognized })
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
      >
        <CircleHelp className="h-4 w-4 shrink-0" aria-hidden="true" />
        Aide Factura
      </button>
      <dialog
        ref={drawer}
        aria-labelledby="help-title"
        onClose={() => { clearResult(); setQuestion('') }}
        className="fixed inset-y-0 left-auto right-0 m-0 h-full max-h-full w-full max-w-md border-0 bg-[#fffefc] p-0 text-stone-900 shadow-2xl backdrop:bg-black/40"
      >
        <header className="flex items-center gap-3 border-b border-stone-200 p-5">
          <span className="rounded-xl bg-[#e8efe9] p-2.5 text-[#234536]"><BookOpen size={20} aria-hidden="true" /></span>
          <h2 id="help-title" className="flex-1 text-lg font-bold">Aide Factura</h2>
          <button
            type="button"
            aria-label="Fermer l’aide"
            title="Fermer l’aide"
            onClick={() => drawer.current?.close()}
            className="rounded-lg p-2 text-stone-600 hover:bg-stone-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <form onSubmit={ask} className="space-y-3 p-5">
          <label htmlFor="help-question" className="block font-semibold">Que souhaitez-vous faire ?</label>
          <textarea
            id="help-question"
            value={question}
            onChange={event => { clearResult(); setQuestion(event.target.value) }}
            placeholder={exampleForPage(pathname)}
            aria-describedby="help-privacy"
            autoComplete="off"
            spellCheck={false}
            maxLength={500}
            rows={3}
            className="block w-full resize-y rounded-xl border border-stone-300 bg-white p-3 text-base outline-none focus:border-[#234536] focus:ring-2 focus:ring-[#e8efe9]"
          />
          <p id="help-privacy" className="text-xs leading-5 text-stone-600">
            Votre texte reste sur cet appareil. Seul le sujet reconnu peut être transmis à Gemini.
          </p>
          <button
            type="submit"
            disabled={!question.trim() || loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#234536] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {loading ? 'Recherche en cours…' : 'Obtenir de l’aide'}
            {loading ? <LoaderCircle className="animate-spin" size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>
        <section aria-live="polite" className="px-5 pb-6 text-sm leading-6">
          {result?.state === 'unknown' && (
            <p>Je n’ai pas reconnu le sujet. Essayez une action précise, par exemple « {exampleForPage(pathname)} ».</p>
          )}
          {topic && result && !loading && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
              <h3 className="text-base font-bold">{helpGuide[topic].title}</h3>
              {result.state === 'answered' ? (
                <p className="whitespace-pre-line break-words">{result.text}</p>
              ) : (
                <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-[#234536]">
                  {helpGuide[topic].steps.map(step => (
                    <li key={step} className="text-pretty">
                      {step.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»')}
                    </li>
                  ))}
                </ol>
              )}
              <p className="text-xs text-stone-500">
                {result.state === 'answered' ? 'Réponse générée par Gemini' : 'Guide local Factura'}
              </p>
              {link && link.to !== pathname && (
                <Link
                  to={link.to}
                  onClick={() => { drawer.current?.close(); closeMenu() }}
                  className="inline-flex items-center gap-2 font-semibold text-[#234536] underline underline-offset-4"
                >
                  {link.label} <ArrowRight size={15} aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </section>
      </dialog>
    </>
  )
}
