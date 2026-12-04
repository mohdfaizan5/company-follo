import { createFileRoute } from '@tanstack/react-router'
import { findPerson } from '#/lib/employee-leave'
import { monthUsage } from '#/lib/leave-policy'
import { apiJson, requireCompanyAccess, requireMember, validUuid } from '#/lib/server-workspace'

/**
 * One shared leave request and its discussion. Only the person who asked, the owner, and HR admins with
 * calendar access can open it. Everyone else gets "not found", so a link reveals nothing on its own.
 */
async function openRequest(request: Request, requestId: string) {
  const scope = await requireMember(request)
  if ('error' in scope) return { error: scope.error }
  const notFound = { error: apiJson({ error: 'This request does not exist, or you do not have access to it.' }, 404) }
  if (!validUuid(requestId)) return notFound
  const { sql, company } = scope
  const rows = await sql`
    WITH target AS (
      SELECT COALESCE(r.request_group_id, r.id) AS key FROM leave_requests r JOIN employments e ON e.id = r.employment_id
      WHERE e.company_id = ${company.company_id} AND (r.id = ${requestId}::uuid OR r.request_group_id = ${requestId}::uuid) LIMIT 1
    )
    SELECT r.id, target.key, r.employment_id, r.start_date::text AS start_date, r.end_date::text AS end_date, r.duration_days, r.reason, r.status,
           r.details, r.created_at, lp.category AS policy_category, p.first_name, p.last_name, p.avatar_url, e.title
    FROM target
    JOIN leave_requests r ON COALESCE(r.request_group_id, r.id) = target.key
    JOIN employments e ON e.id = r.employment_id JOIN people p ON p.id = e.person_id JOIN leave_policies lp ON lp.id = r.leave_policy_id
    ORDER BY r.start_date`
  if (!rows.length) return notFound
  const person = await findPerson(scope)
  const isMine = person?.employment_id === rows[0].employment_id
  const access = await requireCompanyAccess(request, 'calendar', 'read')
  const canReview = !('error' in access) && access.company.company_id === company.company_id && access.company.role !== 'employee'
  if (!isMine && !canReview) return notFound
  return { scope, rows, key: String(rows[0].key), isMine, canReview }
}

export const Route = createFileRoute('/api/leave/$requestId')({
  server: { handlers: {
    GET: async ({ request, params }) => {
      const found = await openRequest(request, params.requestId)
      if ('error' in found) return found.error
      const { scope: { sql, company }, rows, key, isMine, canReview } = found
      const first = rows[0]
      const [comments, history, holidays] = await Promise.all([
        sql`SELECT id, author_name, body, created_at, author_membership_id = ${company.membership_id}::uuid AS mine
            FROM leave_request_comments WHERE request_id = ${key}::uuid AND company_id = ${company.company_id} ORDER BY created_at`,
        sql`SELECT r.start_date::text AS start_date, r.end_date::text AS end_date, r.duration_days, r.status, lp.category AS policy_category
            FROM leave_requests r JOIN leave_policies lp ON lp.id = r.leave_policy_id
            WHERE r.employment_id = ${first.employment_id} AND r.status IN ('pending', 'approved')`,
        sql`SELECT holiday_date::text AS date FROM holidays WHERE company_id = ${company.company_id}`,
      ])
      const month = String(first.start_date).slice(0, 7)
      return apiJson({
        id: key, isMine, canReview,
        person: { name: `${first.first_name} ${first.last_name ?? ''}`.trim(), title: first.title, avatar_url: first.avatar_url },
        reason: first.reason, details: first.details, created_at: first.created_at,
        parts: rows.map((row) => ({ id: row.id, start_date: row.start_date, end_date: row.end_date, duration_days: row.duration_days, status: row.status, policy_category: row.policy_category, waived: Boolean((row.details as { waived?: unknown } | null)?.waived) })),
        month, usage: monthUsage(history as Parameters<typeof monthUsage>[0], month, company.working_days as number[], new Set(holidays.map((row) => String(row.date)))),
        comments,
      })
    },
    POST: async ({ request, params }) => {
      const found = await openRequest(request, params.requestId)
      if ('error' in found) return found.error
      const { scope: { sql, company, userId }, key } = found
      const payload = await request.json().catch(() => null) as { body?: unknown } | null
      const body = typeof payload?.body === 'string' ? payload.body.trim() : ''
      if (!body || body.length > 2000) return apiJson({ error: 'Write a message of up to 2000 characters.' }, 400)
      await sql`INSERT INTO leave_request_comments (company_id, request_id, author_membership_id, author_name, body)
        VALUES (${company.company_id}, ${key}::uuid, ${company.membership_id}::uuid,
          COALESCE((SELECT name FROM "user" WHERE id = ${userId}), 'Member'), ${body})`
      return apiJson({ ok: true }, 201)
    },
  } },
})
