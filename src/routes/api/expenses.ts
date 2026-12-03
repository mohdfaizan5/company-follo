import { createFileRoute } from '@tanstack/react-router'
import { requireCompanyAccess, validUuid } from '#/lib/server-workspace'

function json(data: unknown, status = 200) {
  return Response.json(data, { status })
}

export const Route = createFileRoute('/api/expenses')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const scope = await requireCompanyAccess(request, 'expenses', 'read')
        if ('error' in scope) return scope.error
        const url = new URL(request.url)
        const personId = url.searchParams.get('person')
        const requestedPage = Number(url.searchParams.get('page') ?? '1')
        const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1
        const pageSize = 10
        const offset = (page - 1) * pageSize
        const [rows, countRows, monthlyTotals, expenseBreakdown, labels] = await Promise.all([
          scope.sql`
        SELECT x.id, x.employment_id, x.label, x.category, x.amount, x.currency, x.incurred_on::text AS incurred_on, x.notes, x.created_at,
               p.id AS person_id, p.first_name, p.last_name, p.nickname
        FROM expenses x LEFT JOIN employments e ON e.id = x.employment_id LEFT JOIN people p ON p.id = e.person_id
        WHERE x.company_id = ${scope.company.company_id} AND (${personId}::uuid IS NULL OR p.id = ${personId}::uuid)
        ORDER BY x.incurred_on DESC, x.created_at DESC LIMIT ${pageSize} OFFSET ${offset}`,
          scope.sql`
        SELECT COUNT(*)::int AS total
        FROM expenses x LEFT JOIN employments e ON e.id = x.employment_id
        WHERE x.company_id = ${scope.company.company_id} AND (${personId}::uuid IS NULL OR e.person_id = ${personId}::uuid)`,
          scope.sql`
        SELECT to_char(date_trunc('month', x.incurred_on), 'YYYY-MM') AS month,
               x.currency, SUM(x.amount)::text AS amount
        FROM expenses x LEFT JOIN employments e ON e.id = x.employment_id
        WHERE x.company_id = ${scope.company.company_id}
          AND (${personId}::uuid IS NULL OR e.person_id = ${personId}::uuid)
        GROUP BY month, x.currency
        ORDER BY month`,
          scope.sql`
        SELECT COALESCE(NULLIF(x.category, ''), 'Unlabelled') AS label, x.currency, SUM(x.amount)::text AS amount
        FROM expenses x LEFT JOIN employments e ON e.id = x.employment_id
        WHERE x.company_id = ${scope.company.company_id}
          AND (${personId}::uuid IS NULL OR e.person_id = ${personId}::uuid)
        GROUP BY COALESCE(NULLIF(x.category, ''), 'Unlabelled'), x.currency
        ORDER BY SUM(x.amount) DESC, label`,
          scope.sql`
        SELECT DISTINCT x.category AS label
        FROM expenses x
        WHERE x.company_id = ${scope.company.company_id}
          AND x.category IS NOT NULL
          AND x.category <> ''
        ORDER BY x.category
        LIMIT 50`,
        ])
        return json({
          expenses: rows,
          total: Number(countRows[0]?.total ?? 0),
          page,
          pageSize,
          monthlyTotals,
          expenseBreakdown,
          labels: labels.map((row) => String(row.label)),
        })
      },
      POST: async ({ request }) => {
        const scope = await requireCompanyAccess(request, 'expenses', 'write')
        if ('error' in scope) return scope.error
        const body = (await request.json().catch(() => null)) as {
          label?: string
          amount?: string
          currency?: string
          incurredOn?: string
          notes?: string
          category?: string
          employmentId?: string | null
        } | null
        if (!body) return json({ error: 'Enter expense details.' }, 400)
        const label = body.label?.trim().slice(0, 120)
        const amount = String(body.amount ?? '').trim()
        if (!label) return json({ error: 'Describe the expense.' }, 400)
        if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
          return json({ error: 'Enter a positive amount.' }, 400)
        const currency = body.currency
        const incurredOn = body.incurredOn
        if (currency !== 'INR' && currency !== 'USD')
          return json({ error: 'Choose INR or USD.' }, 400)
        if (!incurredOn || !/^\d{4}-\d{2}-\d{2}$/.test(incurredOn))
          return json({ error: 'Enter an incurred date.' }, 400)
        const employmentId = body.employmentId || null
        const category = body.category?.trim().slice(0, 60) || null
        if (
          employmentId &&
          (!validUuid(employmentId) ||
            !(
              await scope.sql`SELECT id FROM employments WHERE id = ${employmentId}::uuid AND company_id = ${scope.company.company_id}`
            ).length)
        )
          return json({ error: 'Choose a person in this company.' }, 400)
        const [expense] =
          await scope.sql`INSERT INTO expenses (company_id, employment_id, label, category, amount, currency, incurred_on, notes)
        VALUES (${scope.company.company_id}, ${employmentId}::uuid, ${label}, ${category}, ${amount}::numeric, ${currency}::companyfollo_currency, ${incurredOn}::date, ${body.notes?.trim().slice(0, 500) || null}) RETURNING id`
        return json({ expense }, 201)
      },
      PATCH: async ({ request }) => {
        const scope = await requireCompanyAccess(request, 'expenses', 'write')
        if ('error' in scope) return scope.error
        const id = new URL(request.url).searchParams.get('id')
        if (!id || !validUuid(id)) return json({ error: 'Expense not found.' }, 404)
        const body = (await request.json().catch(() => null)) as {
          label?: string; category?: string; amount?: string; currency?: string; incurredOn?: string; notes?: string; employmentId?: string | null
        } | null
        if (!body) return json({ error: 'Enter expense details.' }, 400)
        const label = body.label?.trim().slice(0, 120)
        const amount = String(body.amount ?? '').trim()
        if (!label) return json({ error: 'Describe the expense.' }, 400)
        if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
          return json({ error: 'Enter a positive amount.' }, 400)
        if (body?.currency !== 'INR' && body?.currency !== 'USD')
          return json({ error: 'Choose INR or USD.' }, 400)
        if (!body.incurredOn || !/^\d{4}-\d{2}-\d{2}$/.test(body.incurredOn))
          return json({ error: 'Enter an incurred date.' }, 400)
        const employmentId = body.employmentId || null
        if (
          employmentId &&
          (!validUuid(employmentId) ||
            !(await scope.sql`SELECT id FROM employments WHERE id = ${employmentId}::uuid AND company_id = ${scope.company.company_id}`).length)
        )
          return json({ error: 'Choose a person in this company.' }, 400)
        const category = body.category?.trim().slice(0, 60) || null
        const updated = (await scope.sql`UPDATE expenses SET employment_id = ${employmentId}::uuid, label = ${label}, category = ${category}, amount = ${amount}::numeric, currency = ${body.currency}::companyfollo_currency, incurred_on = ${body.incurredOn}::date, notes = ${body.notes?.trim().slice(0, 500) || null} WHERE id = ${id}::uuid AND company_id = ${scope.company.company_id} RETURNING id`).at(0)
        return updated ? json({ ok: true }) : json({ error: 'Expense not found.' }, 404)
      },
      DELETE: async ({ request }) => {
        const scope = await requireCompanyAccess(request, 'expenses', 'write')
        if ('error' in scope) return scope.error
        const id = new URL(request.url).searchParams.get('id')
        if (!id || !validUuid(id))
          return json({ error: 'Expense not found.' }, 404)
        const deleted = (
          await scope.sql`DELETE FROM expenses WHERE id = ${id}::uuid AND company_id = ${scope.company.company_id} RETURNING id`
        ).at(0)
        return deleted
          ? json({ ok: true })
          : json({ error: 'Expense not found.' }, 404)
      },
    },
  },
})
