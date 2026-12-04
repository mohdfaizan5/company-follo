import { createFileRoute } from '@tanstack/react-router'
import { apiJson, requireMember, validUuid } from '#/lib/server-workspace'
import { findPerson, submitEmployeeRequest } from '#/lib/employee-leave'
import type { EmployeeRequest } from '#/lib/employee-leave'

/**
 * A signed-in person's own record: profile, leave, upcoming holidays, published docs, their salary and payments.
 * It never returns anything about other people, so every role can use it.
 */
export const Route = createFileRoute('/api/me')({
  server: { handlers: {
    GET: async ({ request }) => {
      const scope = await requireMember(request)
      if ('error' in scope) return scope.error
      const { sql, company } = scope
      const companyId = company.company_id
      const today = new Date().toISOString().slice(0, 10)

      const person = await findPerson(scope)

      const [holidays, docs] = await Promise.all([
        // Every year, because the dashboard can be turned back to any month.
        sql`SELECT id, name, kind, holiday_date::text AS date FROM holidays WHERE company_id = ${companyId} ORDER BY holiday_date`,
        sql`SELECT id, title, kind, visibility, updated_at FROM handbook_documents WHERE company_id = ${companyId} AND status = 'published' ORDER BY kind, title`,
      ])
      const base = {
        company: { name: company.company_name, logo_url: company.logo_url, currency: company.default_currency, working_days: company.working_days, role: company.role },
        holidays, docs, today, person,
      }
      if (!person) return apiJson({ ...base, leave: [], payments: [], salaries: [], salaryEdits: [] })

      const [leave, payments, salaries, salaryEdits] = await Promise.all([
        sql`SELECT r.id, r.leave_policy_id, r.start_date::text AS start_date, r.end_date::text AS end_date, r.duration_days, r.reason, r.status, r.entry_type,
                   r.request_group_id, r.details, lp.name AS policy_name, lp.category AS policy_category
            FROM leave_requests r JOIN leave_policies lp ON lp.id = r.leave_policy_id
            WHERE r.employment_id = ${person.employment_id} AND r.status <> 'cancelled'
            ORDER BY r.start_date DESC`,
        // Drafts are HR's working notes; a person sees payments once they are scheduled or paid.
        sql`SELECT id, amount, currency, status, paid_on::text AS paid_on, period_start::text AS period_start, period_end::text AS period_end, notes, created_at
            FROM payments WHERE employment_id = ${person.employment_id} AND status IN ('scheduled', 'paid')
            ORDER BY COALESCE(paid_on, period_end, created_at::date) DESC`,
        sql`SELECT id, amount, currency, effective_from::text AS effective_from, created_at::text AS created_at
            FROM compensation_records WHERE employment_id = ${person.employment_id} AND kind = 'salary' ORDER BY effective_from`,
        // Only edits to salary records; the rest of a person's activity is HR's.
        sql`SELECT id, summary, changes, created_at FROM person_activity
            WHERE person_id = ${person.id} AND organization_id = ${company.organization_id} AND summary = 'Corrected a salary record'
            ORDER BY created_at DESC LIMIT 20`,
      ])
      return apiJson({ ...base, leave, payments, salaries, salaryEdits })
    },
    POST: async ({ request }) => {
      const scope = await requireMember(request)
      if ('error' in scope) return scope.error
      const person = await findPerson(scope)
      if (!person) return apiJson({ error: 'Your profile is not linked yet. Ask HR.' }, 404)
      const body = await request.json().catch(() => null) as (EmployeeRequest & { action?: string; requestId?: string }) | null
      if (body?.action === 'requestLeave') return submitEmployeeRequest(scope, person, body)
      if (body?.action === 'cancelRequest') {
        if (!validUuid(body.requestId ?? '')) return apiJson({ error: 'Request not found.' }, 404)
        // A request split into paid and unpaid days is cancelled as one.
        const cancelled = await scope.sql`UPDATE leave_requests SET status = 'cancelled'::companyfollo_leave_request_status
          WHERE (id = ${body.requestId}::uuid OR request_group_id = ${body.requestId}::uuid)
            AND employment_id = ${person.employment_id} AND status = 'pending' RETURNING id`
        return cancelled.length ? apiJson({ ok: true }) : apiJson({ error: 'Only requests still awaiting approval can be cancelled.' }, 409)
      }
      return apiJson({ error: 'Unknown action.' }, 400)
    },
  } },
})
