type RouteLocation = { pathname: string; search: string; hash: string }

export function authReturnState({ pathname, search, hash }: RouteLocation) {
  return { returnTo: pathname + search + hash }
}

export function authDestination(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('returnTo' in state)) return '/'
  const target = state.returnTo
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//') ||
      target.includes('\\')) return '/'

  const origin = 'https://factura.invalid'
  const url = new URL(target, origin)
  if (url.origin !== origin || url.pathname.startsWith('//')) return '/'
  if (/^\/(login|mfa|forgot-password|reset-password)\/?$/i.test(url.pathname)) return '/'
  return url.pathname + url.search + url.hash
}
