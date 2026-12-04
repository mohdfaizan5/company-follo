import { Navigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'

/** Sends a signed-out visitor to sign in, remembering the page they were trying to open. */
export function RedirectToLogin() {
  const router = useRouter()
  // Read once: the location changes to /login while the page asking for this is still mounted.
  const [from] = useState(() => router.state.location)
  // The dashboard shell unmounts as soon as the address changes, which remounts that page for a moment.
  // The redirect is already under way then, and redirecting again would remember /login itself.
  if (from.pathname === '/login') return null
  return <Navigate to="/login" search={{ redirectTo: from.href }} replace />
}
