import { useEffect, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Bot, LoaderCircle, MessageCircleQuestion, Send, X } from 'lucide-react'
import { helpGuide } from '../../supabase/functions/_shared/factura-help.ts'
import type { HelpTopic } from '../../supabase/functions/_shared/factura-help.ts'
import { helpDestination, recognizeHelpTopic } from '../lib/facturaHelp'
import type { UserRole } from '../lib/roles'
import { supabase } from '../lib/supabase'
import { isTestSessionEnabled } from '../lib/testSession'

type Props = {
  role: UserRole | null
  dialogRef: RefObject<HTMLDialogElement | null>
  onOpen: () => void
  onClose: () => void
}

type Reply =
  | { state: 'welcome' | 'unknown' | 'loading'; topic?: HelpTopic }
  | { state: 'guide'; topic: HelpTopic }
  | { state: 'answered'; topic: HelpTopic; text: string }

type Turn = {
  id: number
  question: string
  reply: Reply
}

function exampleForPage(pathname: string) {
  if (pathname === '/users') return 'Comment réinitialiser un mot de passe ?'
  if (pathname === '/security') return 'Comment activer la double authentification ?'
  if (pathname === '/approvals') return 'Comment approuver une facture ?'
  if (pathname.startsWith('/clients')) return 'Comment ajouter un client ?'
  if (pathname === '/products') return 'Comment créer un produit ?'
  if (pathname === '/reminders') return 'Comment configurer un rappel ?'
  if (pathname.startsWith('/invoices/')) return 'Comment soumettre une facture pour envoi ?'
  return 'Comment créer une facture ?'
}

export default function FacturaHelp({ role, dialogRef, onOpen, onClose }: Props) {
  const { pathname } = useLocation()
  const request = useRef<AbortController | null>(null)
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState<Turn[]>([])
  const nextTurnId = useRef(0)
  const bottom = useRef<HTMLDivElement>(null)
  const previousReply = turns.at(-1)?.reply
  const loading = previousReply?.state === 'loading'
  const suggestions = [
    exampleForPage(pathname),
    'Comment récupérer une facture supprimée ?',
    'Comment imprimer sans approbation ?',
  ]

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns])

  function finishTurn(id: number, reply: Reply) {
    setTurns(current => current.map(turn => turn.id === id ? { ...turn, reply } : turn))
  }

  async function sendQuestion(input: string) {
    const submitted = input.trim()
    if (!submitted || loading) return
    const id = nextTurnId.current++
    setQuestion('')
    const greeting = /^(bonjour|bonsoir|salut|coucou|hello|hi|hey|bon matin|bonne soiree)(\s|[!.?,]*)$/i
      .test(submitted.normalize('NFD').replace(/\p{M}/gu, ''))
    const recognized = greeting ? null : recognizeHelpTopic(submitted, pathname, previousReply?.topic)
    if (!recognized) {
      setTurns(current => [...current, {
        id,
        question: submitted,
        reply: greeting ? { state: 'welcome' } : { state: 'unknown' },
      }])
      return
    }
    if (recognized === 'recover-invoice' || recognized === 'recover-without-backup' ||
        recognized === 'backups' || isTestSessionEnabled || !navigator.onLine) {
      setTurns(current => [...current, { id, question: submitted, reply: { state: 'guide', topic: recognized } }])
      return
    }

    const controller = new AbortController()
    request.current = controller
    setTurns(current => [...current, { id, question: submitted, reply: { state: 'loading', topic: recognized } }])
    try {
      const { data, error } = await supabase.functions.invoke<{ answer?: unknown }>('factura-help', {
        body: { topic: recognized },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      })
      if (controller.signal.aborted) return
      const answer = typeof data?.answer === 'string' ? data.answer.trim() : ''
      if (error || !answer) {
        finishTurn(id, { state: 'guide', topic: recognized })
        return
      }
      finishTurn(id, { state: 'answered', topic: recognized, text: answer })
    } catch {
      if (!controller.signal.aborted) finishTurn(id, { state: 'guide', topic: recognized })
    }
  }

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendQuestion(question)
  }

  return (
    <>
      <button
        type="button"
        aria-label="Ouvrir Aide Factura"
        aria-haspopup="dialog"
        title="Aide Factura"
        onClick={onOpen}
        className="fixed bottom-5 right-5 z-30 grid h-14 w-14 place-items-center rounded-full bg-[#234536] text-white shadow-lg ring-1 ring-white/30 transition hover:scale-105 hover:bg-[#19382b] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#234536] sm:bottom-7 sm:right-7"
      >
        <MessageCircleQuestion className="h-6 w-6" aria-hidden="true" />
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="help-title"
        onCancel={event => { event.preventDefault(); onClose() }}
        onClose={() => setQuestion('')}
        className="fixed inset-0 m-0 flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col overflow-hidden border-0 bg-[#faf9f6] p-0 text-stone-900 shadow-2xl backdrop:bg-stone-950/35 [&:not([open])]:hidden sm:inset-y-4 sm:left-auto sm:right-4 sm:h-[calc(100dvh-2rem)] sm:max-h-none sm:w-[min(28rem,calc(100vw-2rem))] sm:rounded-2xl sm:border sm:border-stone-200"
      >
        <header className="flex shrink-0 items-center gap-3 border-b border-stone-200 bg-white px-5 py-4">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-[#e8efe9] text-[#234536]"><Bot size={21} aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 id="help-title" className="font-bold">Aide Factura</h2>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Assistant de Factura</p>
          </div>
          <button
            type="button"
            aria-label="Fermer l’aide"
            title="Fermer l’aide"
            onClick={onClose}
            className="rounded-lg p-2 text-stone-600 hover:bg-stone-100"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <section aria-live="polite" aria-label="Conversation avec Aide Factura" className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="mx-auto flex max-w-2xl flex-col gap-5">
            {turns.length === 0 && (
              <div className="flex items-start gap-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e8efe9] text-[#234536]"><Bot size={17} aria-hidden="true" /></span>
                <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-stone-200 bg-white px-4 py-3 text-sm leading-6 shadow-sm">
                  Bonjour, que souhaitez-vous faire dans Factura ?
                </div>
              </div>
            )}
            {turns.map(turn => {
              const reply = turn.reply
              const topic = reply.topic
              const link = topic ? helpDestination(topic, role) : null
              return (
                <div key={turn.id} className="space-y-3">
                  <div className="flex justify-end">
                    <p className="max-w-[86%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-[#234536] px-4 py-3 text-sm leading-6 text-white shadow-sm">{turn.question}</p>
                  </div>
                  <div className="flex items-start gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#e8efe9] text-[#234536]"><Bot size={17} aria-hidden="true" /></span>
                    <div className="max-w-[90%] space-y-3 rounded-2xl rounded-tl-md border border-stone-200 bg-white px-4 py-3 text-sm leading-6 shadow-sm">
                      {reply.state === 'welcome' && <p>Bonjour ! Comment puis-je vous aider dans Factura aujourd’hui ?</p>}
                      {reply.state === 'unknown' && <p>Pouvez-vous préciser l’action ou le document concerné ?</p>}
                      {reply.state === 'loading' && <p className="flex items-center gap-2 text-stone-500"><LoaderCircle className="animate-spin" size={16} aria-hidden="true" /> Je prépare une réponse…</p>}
                      {topic && reply.state !== 'loading' && (
                        <>
                          {reply.state === 'answered' ? (
                            <p className="whitespace-pre-line break-words">{reply.text}</p>
                          ) : (
                            <>
                              <h3 className="font-semibold">{helpGuide[topic].title}</h3>
                              <ol className="list-decimal space-y-2 pl-5 marker:font-semibold marker:text-[#234536]">
                                {helpGuide[topic].steps.map(step => <li key={step} className="text-pretty">{step.replaceAll('« ', '«\u00a0').replaceAll(' »', '\u00a0»')}</li>)}
                              </ol>
                            </>
                          )}
                          {link && link.to !== pathname && <Link to={link.to} onClick={onClose} className="inline-flex items-center gap-2 font-semibold text-[#234536] underline underline-offset-4">{link.label}<ArrowRight size={15} aria-hidden="true" /></Link>}
                          <p className="text-xs text-stone-500">{reply.state === 'answered' ? 'Gemini · Aide Factura' : 'Guide Factura'}</p>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
            {(!previousReply || previousReply.state === 'unknown' || previousReply.state === 'welcome') && (
              <div className="flex flex-wrap gap-2" aria-label="Suggestions de questions" role="group">
                {suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void sendQuestion(suggestion)}
                    className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-xs font-medium text-[#234536] hover:border-[#a9bcaf] hover:bg-[#f0f5f1]"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            <div ref={bottom} />
          </div>
        </section>
        <form onSubmit={ask} className="shrink-0 border-t border-stone-200 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <div className="mx-auto max-w-2xl">
            <div className="flex items-end gap-2 rounded-2xl border border-stone-300 bg-[#faf9f6] p-2 transition focus-within:border-[#234536] focus-within:ring-2 focus-within:ring-[#e8efe9]">
              <label htmlFor="help-question" className="sr-only">Votre message</label>
              <textarea
                id="help-question"
                value={question}
                onChange={event => setQuestion(event.target.value)}
                placeholder={exampleForPage(pathname)}
                aria-describedby="help-privacy"
                autoComplete="off"
                maxLength={500}
                rows={1}
                className="max-h-32 min-h-10 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-base outline-none"
              />
              <button type="submit" aria-label="Envoyer le message" title="Envoyer" disabled={!question.trim() || loading} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#234536] text-white transition hover:bg-[#19382b] disabled:cursor-not-allowed disabled:opacity-40">
                {loading ? <LoaderCircle className="animate-spin" size={18} aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
              </button>
            </div>
            <p id="help-privacy" className="px-1 pt-2 text-center text-[11px] leading-4 text-stone-500">
              Votre message reste sur cet appareil. Seul le sujet reconnu est envoyé à Gemini.
            </p>
          </div>
        </form>
      </dialog>
    </>
  )
}
