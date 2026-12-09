export type AppToast = {
  type: 'success' | 'error'
  message: string
}

const TOAST_EVENT = 'factura:toast'

export function showToast(toast: AppToast): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<AppToast>(TOAST_EVENT, { detail: toast }))
}

export function subscribeToToasts(
  listener: (toast: AppToast) => void,
): () => void {
  if (typeof window === 'undefined') return () => {}

  function handleToasts(event: Event) {
    listener((event as CustomEvent<AppToast>).detail)
  }

  window.addEventListener(TOAST_EVENT, handleToasts)
  return () => window.removeEventListener(TOAST_EVENT, handleToasts)
}
