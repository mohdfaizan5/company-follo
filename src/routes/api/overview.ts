import { createFileRoute } from '@tanstack/react-router'
import {
  hasCompanyPermission,
  requireCompanyAccess,
} from '#/lib/server-workspace'

type WorkforcePerson = {
  id: string
  first_name: string
  last_name: string | null
  avatar_url: string | null
  title: string
  availability: 'at_work' | 'away' | 'remote'
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status })
}

export const Route = createFileRoute('/api/overview')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const scope = await requireCompanyAccess(request, 'overview', 'read')
        if ('error' in scope) return scope.error

        const [
          canReadPeople,
          canReadCalendar,
          canReadPayroll,
          canReadExpenses,
        ] = await Promise.all([
          hasCompanyPermission(scope, 'people', 'read'),
          hasCompanyPermission(scope, 'calendar', 'read'),
          hasCompanyPermission(scope, 'payroll', 'read'),
          hasCompanyPermission(scope, 'expenses', 'read'),
        ])
        const companyId = scope.company.company_id
        const [counts, workforce, holidays, expenseBreakdown] =
          await Promise.all([
            scope.sql`
            SELECT
              CASE WHEN ${canReadPeople}::boolean THEN (
                SELECT COUNT(*)::int FROM employments
                WHERE company_id = ${companyId} AND status <> 'ended'
              ) ELSE 0 END AS people_count,
              CASE WHEN ${canReadCalendar}::boolean THEN (
                SELECT COUNT(*)::int FROM leave_requests lr
                JOIN employments e ON e.id = lr.employment_id
                WHERE e.company_id = ${companyId} AND lr.status = 'pending'
              ) ELSE 0 END AS pending_leave_count,
              CASE WHEN ${canReadPayroll}::boolean THEN (
                SELECT COUNT(*)::int FROM payments pay
                JOIN employments e ON e.id = pay.employment_id
                WHERE e.company_id = ${companyId}
                  AND pay.created_at >= date_trunc('month', now())
              ) ELSE 0 END AS payments_count`,
            canReadPeople && canReadCalendar
              ? scope.sql`
                SELECT p.id, p.first_name, p.last_name, p.avatar_url, e.title,
                  CASE active_leave.category
                    WHEN 'wfh' THEN 'remote'
                    WHEN 'paid' THEN 'away'
                    WHEN 'unpaid' THEN 'away'
                    ELSE 'at_work'
                  END AS availability
                FROM employments e
                JOIN people p ON p.id = e.person_id
                LEFT JOIN LATERAL (
                  SELECT lp.category
                  FROM leave_requests lr
                  JOIN leave_policies lp ON lp.id = lr.leave_policy_id
                  WHERE lr.employment_id = e.id
                    AND lr.status = 'approved'
                    AND lr.start_date <= CURRENT_DATE
                    AND lr.end_date >= CURRENT_DATE
                  LIMIT 1
                ) active_leave ON true
                WHERE e.company_id = ${companyId} AND e.status <> 'ended'
                ORDER BY p.first_name, p.last_name`
              : Promise.resolve([]),
            canReadCalendar
              ? scope.sql`
                SELECT id, name, kind, holiday_date::text AS date
                FROM holidays
                WHERE company_id = ${companyId} AND holiday_date >= CURRENT_DATE
                ORDER BY holiday_date
                LIMIT 4`
              : Promise.resolve([]),
            canReadExpenses
              ? scope.sql`
                SELECT label, currency, SUM(amount)::text AS amount
                FROM expenses
                WHERE company_id = ${companyId}
                  AND incurred_on >= date_trunc('month', CURRENT_DATE)::date
                  AND incurred_on < (date_trunc('month', CURRENT_DATE) + interval '1 month')::date
                GROUP BY label, currency
                ORDER BY SUM(amount) DESC, label
                LIMIT 6`
              : Promise.resolve([]),
          ])

        const people = workforce as WorkforcePerson[]
        return json({
          peopleCount: counts.at(0)?.people_count ?? 0,
          pendingLeaveCount: counts.at(0)?.pending_leave_count ?? 0,
          paymentsThisMonthCount: counts.at(0)?.payments_count ?? 0,
          workforce: {
            atWork: people.filter(
              (person) => person.availability === 'at_work',
            ),
            away: people.filter((person) => person.availability === 'away'),
            remote: people.filter((person) => person.availability === 'remote'),
          },
          holidays,
          expenseBreakdown,
        })
      },
    },
  },
})
