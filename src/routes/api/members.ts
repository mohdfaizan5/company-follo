import { createFileRoute } from '@tanstack/react-router'
import { auth } from '#/lib/auth'
import { getClient } from '#/db'
import { apiJson, parseAccessLimits, validUuid } from '#/lib/server-workspace'

/** Owner-only: lists HR admins and edits the per-member limits that sit on top of the role rules. */
export const Route = createFileRoute('/api/members')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const scope = await ownerScope(request)
        if ('error' in scope) return scope.error
        const rows = await scope.sql`
          SELECT m.id, m.access_limits, COALESCE(NULLIF(u.name, ''), u.email) AS name, u.email
          FROM organization_memberships m JOIN "user" u ON u.id = m.app_user_id
          WHERE m.organization_id = ${scope.organizationId} AND m.role = 'hr_admin'
          ORDER BY m.created_at ASC`
        return apiJson({
          members: rows.map((row) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            limits: parseAccessLimits('hr_admin', row.access_limits),
          })),
        })
      },
      PATCH: async ({ request }) => {
        const scope = await ownerScope(request)
        if ('error' in scope) return scope.error
        const body = (await request.json().catch(() => null)) as {
          membershipId?: string
          limits?: {
            finance?: unknown
            sensitive?: unknown
            activity?: unknown
            company?: unknown
            offboarding?: unknown
          }
        } | null
        const limits = body?.limits
        if (
          !body?.membershipId ||
          !validUuid(body.membershipId) ||
          typeof limits?.finance !== 'boolean' ||
          typeof limits.sensitive !== 'boolean' ||
          typeof limits.company !== 'boolean' ||
          typeof limits.offboarding !== 'boolean' ||
          (limits.activity !== 'all' && limits.activity !== 'own')
        )
          return apiJson({ error: 'Invalid access limits.' }, 400)
        // Stored as explicit keys so a later reader never has to guess a default.
        const stored = JSON.stringify({
          finance: limits.finance,
          sensitive: limits.sensitive,
          activity: limits.activity,
          company: limits.company,
          offboarding: limits.offboarding,
        })
        const updated = (
          await scope.sql`UPDATE organization_memberships SET access_limits = ${stored}::jsonb
            WHERE id = ${body.membershipId}::uuid AND organization_id = ${scope.organizationId} AND role = 'hr_admin'
            RETURNING id`
        ).at(0)
        if (!updated) return apiJson({ error: 'HR admin not found.' }, 404)
        return apiJson({ ok: true })
      },
    },
  },
})

async function ownerScope(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user)
    return { error: apiJson({ error: 'Sign in to continue.' }, 401) }
  const sql = await getClient()
  if (!sql) return { error: apiJson({ error: 'Database unavailable.' }, 503) }
  const membership = (
    await sql`SELECT m.organization_id, m.role FROM organization_memberships m
      JOIN companies c ON c.organization_id = m.organization_id
      WHERE m.app_user_id = ${session.user.id} ORDER BY c.created_at ASC LIMIT 1`
  ).at(0)
  if (!membership || membership.role !== 'owner')
    return {
      error: apiJson(
        { error: 'Only the owner can change access limits.' },
        403,
      ),
    }
  return { sql, organizationId: membership.organization_id }
}
