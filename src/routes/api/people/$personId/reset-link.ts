import { createFileRoute } from '@tanstack/react-router'
import { auth } from '#/lib/auth'
import { createResetToken, resetRefusal } from '#/lib/password-reset'
import { apiJson, requireCompanyAccess, validUuid } from '#/lib/server-workspace'

export const Route = createFileRoute('/api/people/$personId/reset-link')({
  server: { handlers: {
    POST: async ({ request, params }) => {
      const scope = await requireCompanyAccess(request, 'people', 'write')
      if ('error' in scope) return scope.error
      const { sql, company } = scope
      if (!validUuid(params.personId)) return apiJson({ error: 'Person not found.' }, 404)
      const person = (await sql`SELECT p.id, p.work_email, p.personal_email, e.status, i.email AS invited_email, i.accepted_by_user_id
        FROM people p JOIN employments e ON e.person_id = p.id
        LEFT JOIN person_invitations i ON i.person_id = p.id AND i.company_id = e.company_id
        WHERE p.id = ${params.personId}::uuid AND e.company_id = ${company.company_id} ORDER BY e.created_at DESC LIMIT 1`).at(0)
      if (!person) return apiJson({ error: 'Person not found.' }, 404)
      if (person.status === 'ended') return apiJson({ error: 'This person has left, so their account has no access to restore.' }, 409)
      // The account that accepted the invitation. Re-inviting clears that link, so then match by their addresses.
      const emails = [person.invited_email, person.personal_email, person.work_email].filter(Boolean).map((email) => String(email).toLowerCase())
      const accounts = await sql`SELECT u.id, u.email, m.role::text AS role,
          EXISTS (SELECT 1 FROM organization_memberships o WHERE o.app_user_id = u.id AND o.organization_id <> ${company.organization_id}) AS elsewhere
        FROM organization_memberships m JOIN "user" u ON u.id = m.app_user_id
        WHERE m.organization_id = ${company.organization_id}
          AND (u.id = ${person.accepted_by_user_id} OR (${person.accepted_by_user_id}::text IS NULL AND lower(u.email) = ANY(${emails}::text[])))`
      if (accounts.length > 1) return apiJson({ error: 'More than one account matches this person. Check their email addresses.' }, 409)
      const account = accounts.at(0)
      if (!account) return apiJson({ error: 'This person has no account yet. Send them an invitation instead.' }, 409)
      const refusal = resetRefusal({ actorRole: String(company.role), targetRole: String(account.role), isSelf: account.id === scope.userId, inOtherCompany: Boolean(account.elsewhere) })
      if (refusal) return apiJson({ error: refusal }, 403)
      // Only the newest link works.
      await sql`DELETE FROM "verification" WHERE value = ${account.id} AND identifier LIKE 'reset-password:%'`
      const token = await createResetToken((await auth.$context).internalAdapter, String(account.id))
      await sql`INSERT INTO person_activity (person_id, organization_id, actor_membership_id, kind, summary, changes)
        VALUES (${person.id}, ${company.organization_id}, ${company.membership_id}, 'changed', 'Password reset link created', '{}'::jsonb)`
      return apiJson({ url: new URL(`/reset-password?token=${token}`, request.url).toString(), email: account.email }, 201)
    },
  } },
})
