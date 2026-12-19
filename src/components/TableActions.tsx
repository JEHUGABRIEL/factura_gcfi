import { Children, cloneElement, isValidElement, useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { EllipsisVertical } from 'lucide-react'

export default function TableActions({ children }: { children: ReactNode }) {
  const actions = Children.toArray(children)
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const timer = useRef<number>(undefined)
  const pinned = useRef(false)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function open() {
    window.clearTimeout(timer.current)
    const panel = menu.current
    const button = trigger.current
    if (!panel || !button || panel.matches(':popover-open')) return
    const bounds = button.getBoundingClientRect()
    panel.style.left = `${Math.max(8, Math.min(bounds.right - 232, window.innerWidth - 240))}px`
    panel.showPopover()
    panel.style.top = `${bounds.bottom + panel.offsetHeight + 8 <= window.innerHeight
      ? bounds.bottom : Math.max(8, bounds.top - panel.offsetHeight)}px`
  }

  function leave() {
    window.clearTimeout(timer.current)
    if (!pinned.current) timer.current = window.setTimeout(() => menu.current?.hidePopover(), 180)
  }

  if (actions.length <= 3) return <div className="table-actions">{actions}</div>

  return (
    <div className="table-actions">
      <button ref={trigger} type="button" title="Plus d’actions" aria-label="Plus d’actions"
        popoverTarget={id}
        onPointerEnter={event => { if (event.pointerType === 'mouse') open() }}
        onPointerLeave={leave}
        onClick={event => {
          event.preventDefault()
          if (pinned.current) menu.current?.hidePopover()
          else {
            pinned.current = true
            open()
          }
        }}>
        <EllipsisVertical aria-hidden="true" className="h-5 w-5" />
      </button>
      <div ref={menu} id={id} popover="auto" className="table-actions-popover"
        onPointerEnter={() => window.clearTimeout(timer.current)}
        onPointerLeave={leave}
        onToggle={event => { if (event.newState === 'closed') pinned.current = false }}
        onClick={event => {
          if ((event.target as HTMLElement).closest('button, a')) menu.current?.hidePopover()
        }}>
        {actions.map(action => {
          if (!isValidElement<{ title?: string; 'aria-label'?: string; children?: ReactNode }>(action)) return action
          return cloneElement(action, {}, action.props.children,
            <span>{action.props.title ?? action.props['aria-label']}</span>)
        })}
      </div>
    </div>
  )
}
