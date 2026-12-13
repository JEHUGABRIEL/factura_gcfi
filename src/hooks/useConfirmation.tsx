import { useEffect, useRef, useState } from 'react'
import ConfirmModal from '../components/ConfirmModal'

type Confirmation = {
  title: string
  message: string
  confirmLabel: string
  variant?: 'danger' | 'warning'
}

export function useConfirmation() {
  const [options, setOptions] = useState<Confirmation | null>(null)
  const pending = useRef<((confirmed: boolean) => void) | null>(null)

  useEffect(() => () => {
    pending.current?.(false)
    pending.current = null
  }, [])

  function confirm(options: Confirmation): Promise<boolean> {
    if (pending.current) return Promise.resolve(false)
    return new Promise(resolve => {
      pending.current = resolve
      setOptions(options)
    })
  }

  function settle(confirmed: boolean) {
    const resolve = pending.current
    pending.current = null
    setOptions(null)
    resolve?.(confirmed)
  }

  const confirmationModal = options && (
    <ConfirmModal open {...options} onClose={() => settle(false)} onConfirm={() => settle(true)} />
  )
  return { confirm, confirmationModal }
}
