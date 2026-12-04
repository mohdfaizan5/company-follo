import { createFileRoute } from '@tanstack/react-router'
import { apiJson, requireCompanyAccess, validUuid } from '#/lib/server-workspace'
import type { AccessAction } from '#/lib/server-workspace'

/** One person's pay and leave deductions, for whoever manages pay: the owner, and HR while they have Finance access. */
async function openPerson(request: Request, personId: string, action: AccessAction) {
  const scope = await requireCompanyAccess(request, 'payroll', action)
  if ('error' in scope) return { error: scope.error }
  const person = validUuid(personId)
    ? (await scope.sql`SELECT p.id, e.id AS employment_id, e.status, e.start_date::text AS start_date, c.default_currency, c.working_days
        FROM people p JOIN employments e ON e.person_id = p.id JOIN companies c ON c.id = e.company_id
        WHERE p.id = ${personId}::uuid AND c.id = ${scope.company.company_id} ORDER BY e.created_at DESC LIMIT 1`).at(0)
    : undefined
  if (!person) return { error: apiJson({ error: 'Person not found.' }, 404) }
  return { scope, person }
}

export const Route = createFileRoute('/api/people/$personId/pay')({
  server: { handlers: {
    GET: async ({ request, params }) => {
      const found = await openPerson(request, params.personId, 'read')
      if ('error' in found) return found.error
      const { scope: { sql, company }, person } = found
      const [holidays, leave, payments, salaries] = await Promise.all([
        sql`SELECT holiday_date::text AS date FROM holidays WHERE company_id = ${company.company_id}`,
        sql`SELECT r.id, r.start_date::text AS start_date, r.end_date::text AS end_date, r.duration_days, r.reason, r.status,
                   r.request_group_id, r.details, lp.category AS policy_category
            FROM leave_requests r JOIN leave_policies lp ON lp.id = r.leave_policy_id
            WHERE r.employment_id = ${person.employment_id} AND r.status IN ('pending', 'approved') ORDER BY r.start_date DESC`,
        sql`SELECT id, amount, currency, status, paid_on::text AS paid_on, period_start::text AS period_start, period_end::text AS period_end, notes, created_at
            FROM payments WHERE employment_id = ${person.employment_id} AND status IN ('scheduled', 'paid')
            ORDER BY COALESCE(paid_on, period_end, created_at::date) DESC`,
        sql`SELECT id, amount, currency, effective_from::text AS effective_from, created_at::text AS created_at
            FROM compensation_records WHERE employment_id = ${person.employment_id} AND kind = 'salary' ORDER BY effective_from`,
      ])
      return apiJson({
        company: { currency: person.default_currency, working_days: person.working_days },
        person: { id: person.id, start_date: person.start_date },
        today: new Date().toISOString().slice(0, 10),
        holidays, leave, payments, salaries,
      })
    },
    /** Removes the deduction for one unpaid leave, or puts it back. The leave itself is not changed. */
    POST: async ({ request, params }) => {
      const found = await openPerson(request, params.personId, 'write')
      if ('error' in found) return found.error
      const { scope: { sql, company }, person } = found
      const body = await request.json().catch(() => null) as { action?: string; requestId?: string } | null
      if ((body?.action !== 'waive' && body?.action !== 'restore') || !validUuid(body.requestId ?? ''))
        return apiJson({ error: 'Choose a deduction.' }, 400)
      if (person.status === 'ended') return apiJson({ error: 'This person has left. Their records are read-only.' }, 409)
      const waive = body.action === 'waive'
      const waived = JSON.stringify({ waived: { at: new Date().toISOString(), by: company.membership_id } })
      // The change and its history entry are one statement; the entry is only written if a row really changed.
      const changed = await sql`
        WITH updated AS (
          UPDATE leave_requests r
          SET details = CASE WHEN ${waive}::boolean THEN COALESCE(r.details, '{}'::jsonb) || ${waived}::jsonb ELSE r.details - 'waived' END
          FROM leave_policies lp
          WHERE r.id = ${body.requestId}::uuid AND r.employment_id = ${person.employment_id} AND lp.id = r.leave_policy_id
            AND lp.category = 'unpaid' AND r.status IN ('pending', 'approved')
            AND (COALESCE(r.details, '{}'::jsonb) -> 'waived' IS NULL) = ${waive}::boolean
          RETURNING r.start_date::text AS start_date, r.end_date::text AS end_date
        )
        INSERT INTO person_activity (person_id, organization_id, actor_membership_id, kind, summary, changes)
        SELECT ${person.id}::uuid, ${company.organization_id}::uuid, ${company.membership_id}::uuid, 'changed',
          ${waive ? 'Removed a leave deduction' : 'Restored a leave deduction'}::text,
          jsonb_build_object('compensation', jsonb_build_object(
            'from', ${waive ? 'Deducted' : 'Not deducted'}::text,
            'to', ${waive ? 'Not deducted' : 'Deducted'}::text || ': unpaid leave ' || start_date || CASE WHEN end_date <> start_date THEN ' to ' || end_date ELSE '' END))
        FROM updated
        RETURNING id`
      return changed.length ? apiJson({ ok: true }) : apiJson({ error: 'This deduction has already changed. Refresh and check.' }, 409)
    },
  } },
})
