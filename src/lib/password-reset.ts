/**
 * Password reset without an email service: the owner or HR creates a one-time link and hands it over themselves.
 * Better Auth's own /reset-password endpoint redeems it; only the creation of the link is ours.
 */
import { randomBytes } from 'node:crypto'

export const RESET_LINK_SECONDS = 60 * 60

/** Why this account may not be reset by this person, or null when it may. */
export function resetRefusal({ actorRole, targetRole, isSelf, inOtherCompany }: { actorRole: string; targetRole: string; isSelf: boolean; inOtherCompany: boolean }) {
  if (actorRole !== 'owner' && actorRole !== 'hr_admin') return 'Only the owner or HR can create reset links.'
  if (isSelf) return 'You cannot create a reset link for your own account.'
  if (targetRole === 'owner') return "The owner's password cannot be reset from here."
  if (targetRole === 'hr_admin' && actorRole !== 'owner') return 'Only the owner can reset an HR admin.'
  // Otherwise whoever made the link could sign in to the other company as this person.
  if (inOtherCompany) return 'This account also belongs to another company, so it cannot be reset from here.'
  return null
}

type Verifications = { createVerificationValue: (value: { identifier: string; value: string; expiresAt: Date }) => Promise<unknown> }

/** Stores a token in the form Better Auth's reset endpoint looks up. password-reset.test.ts checks that it still does. */
export async function createResetToken(adapter: Verifications, userId: string) {
  const token = randomBytes(24).toString('base64url')
  await adapter.createVerificationValue({ identifier: `reset-password:${token}`, value: userId, expiresAt: new Date(Date.now() + RESET_LINK_SECONDS * 1000) })
  return token
}
