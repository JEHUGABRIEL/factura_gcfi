import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export default function PageTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <h1 className="flex min-w-0 items-center gap-3 text-2xl font-bold leading-tight tracking-tight text-brand-black sm:text-3xl">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-red-100 bg-red-50 text-brand-red"><Icon size={22} aria-hidden="true" /></span>
    <span className="min-w-0 break-words">{children}</span>
  </h1>
}
