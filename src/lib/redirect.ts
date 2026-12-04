const HOME = '/dashboard'
const BASE = 'http://app.invalid'

/**
 * The page to open after signing in. Only paths inside this app are allowed, so a crafted
 * `?redirectTo=` link cannot send someone to another site.
 */
export function safeRedirect(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return HOME
  const url = new URL(value, BASE)
  // `//host`, `/\host` and dot segments can all turn a path into another site's address.
  if (url.origin !== BASE || url.pathname.startsWith('//')) return HOME
  if (url.pathname === '/login' || url.pathname === '/signup') return HOME
  return `${url.pathname}${url.search}${url.hash}`
}

export function validateAuthSearch(search: Record<string, unknown>): { redirectTo?: string } {
  return { redirectTo: typeof search.redirectTo === 'string' ? search.redirectTo : undefined }
}
