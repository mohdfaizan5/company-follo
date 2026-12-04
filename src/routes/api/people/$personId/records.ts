import { createFileRoute } from '@tanstack/react-router'
import { describePay, salaryOn } from '#/lib/pay'
import type { Currency, SalaryRecord } from '#/lib/pay'
import { apiJson, requireCompanyAccess, validUuid } from '#/lib/server-workspace'

type Body = { type?: 'compensation' | 'expense'; recordId?: string; amount?: string; currency?: string; kind?: string; date?: string; label?: string; notes?: string }

// Adds a compensation record or an expense to one person. Payments are recorded from the Payroll page.
export const Route = createFileRoute('/api/people/$personId/records')({
  server: { handlers: {
    POST: async ({ request, params }) => {
      const body = await request.json().catch(() => null) as Body | null
      if (body?.type !== 'compensation' && body?.type !== 'expense') return apiJson({ error: 'Choose what to add.' }, 400)
      const scope = await requireCompanyAccess(request, body.type === 'compensation' ? 'payroll' : 'expenses', 'write')
      if ('error' in scope) return scope.error
      if (!validUuid(params.personId)) return apiJson({ error: 'Person not found.' }, 404)
      const amount = String(body.amount ?? '').trim()
      if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) return apiJson({ error: 'Enter a positive amount with up to two decimals.' }, 400)
      if (body.currency !== 'INR' && body.currency !== 'USD') return apiJson({ error: 'Choose INR or USD.' }, 400)
      if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || Number.isNaN(Date.parse(body.date))) return apiJson({ error: 'Enter a valid date.' }, 400)
      const employment = (await scope.sql`SELECT e.id FROM employments e WHERE e.person_id = ${params.personId}::uuid AND e.company_id = ${scope.company.company_id} AND e.status <> 'ended' ORDER BY e.created_at DESC LIMIT 1`).at(0)
      if (!employment) return apiJson({ error: 'Person not found.' }, 404)
      const notes = body.notes?.trim().slice(0, 500) || null
      if (body.type === 'compensation') {
        if (!['salary', 'bonus', 'adjustment'].includes(body.kind ?? '')) return apiJson({ error: 'Choose a record type.' }, 400)
        const salaries = body.kind === 'salary'
          ? await scope.sql`SELECT id, amount, currency, effective_from::text AS effective_from, created_at::text AS created_at
              FROM compensation_records WHERE employment_id = ${employment.id} AND kind = 'salary'` as SalaryRecord[]
          : []
        const previous = salaryOn(salaries, body.date)
        const added = { kind: body.kind!, amount, currency: body.currency as Currency, effective_from: body.date }
        const field = body.kind === 'salary' ? 'salary' : 'compensation'
        const change = { [field]: { from: previous ? describePay({ ...previous, kind: 'salary' }) : null, to: describePay(added) } }
        const summary = body.kind !== 'salary' ? `Added ${body.kind} record` : previous ? 'Changed salary' : 'Set salary'
        await scope.sql.transaction([
          scope.sql`INSERT INTO compensation_records (employment_id, kind, amount, currency, effective_from, notes)
            VALUES (${employment.id}, ${body.kind}::companyfollo_compensation_kind, ${amount}, ${body.currency}::companyfollo_currency, ${body.date}::date, ${notes})`,
          scope.sql`INSERT INTO person_activity (person_id, organization_id, actor_membership_id, kind, summary, changes)
            VALUES (${params.personId}::uuid, ${scope.company.organization_id}, ${scope.company.membership_id}, 'changed', ${summary}, ${JSON.stringify(change)}::jsonb)`,
        ])
      } else {
        const label = body.label?.trim().slice(0, 120)
        if (!label) return apiJson({ error: 'Describe the expense.' }, 400)
        await scope.sql`INSERT INTO expenses (company_id, employment_id, amount, currency, incurred_on, label, notes)
          VALUES (${scope.company.company_id}, ${employment.id}, ${amount}, ${body.currency}::companyfollo_currency, ${body.date}::date, ${label}, ${notes})`
      }
      return apiJson({ ok: true }, 201)
    },
    PATCH: async ({ request, params }) => {
      const body = await request.json().catch(() => null) as Body | null
      if (body?.type !== 'compensation' || !body.recordId || !validUuid(body.recordId))
        return apiJson({ error: 'Choose a compensation record.' }, 400)
      const scope = await requireCompanyAccess(request, 'payroll', 'write')
      if ('error' in scope) return scope.error
      if (!validUuid(params.personId)) return apiJson({ error: 'Person not found.' }, 404)
      const amount = String(body.amount ?? '').trim()
      if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)
        return apiJson({ error: 'Enter a positive amount with up to two decimals.' }, 400)
      if (body.currency !== 'INR' && body.currency !== 'USD') return apiJson({ error: 'Choose INR or USD.' }, 400)
      if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date) || Number.isNaN(Date.parse(body.date)))
        return apiJson({ error: 'Enter a valid date.' }, 400)
      if (!['salary', 'bonus', 'adjustment'].includes(body.kind ?? ''))
        return apiJson({ error: 'Choose a record type.' }, 400)
      const record = (await scope.sql`SELECT r.id, p.id AS person_id, r.kind::text AS kind, r.amount, r.currency::text AS currency,
          r.effective_from::text AS effective_from, r.notes
        FROM compensation_records r
        JOIN employments e ON e.id = r.employment_id
        JOIN people p ON p.id = e.person_id
        WHERE r.id = ${body.recordId}::uuid AND p.id = ${params.personId}::uuid
          AND e.company_id = ${scope.company.company_id}` ).at(0)
      if (!record) return apiJson({ error: 'Compensation record not found.' }, 404)
      const notes = body.notes?.trim().slice(0, 500) || null
      const before = record as unknown as { kind: string; amount: string; currency: Currency; effective_from: string; notes: string | null }
      const after = { kind: body.kind!, amount, currency: body.currency as Currency, effective_from: body.date }
      const was = describePay(before)
      const is = describePay(after)
      if (was === is && before.notes === notes) return apiJson({ ok: true })
      const field = before.kind === 'salary' || after.kind === 'salary' ? 'salary' : 'compensation'
      const change = was === is ? { 'compensation notes': { from: before.notes, to: notes } } : { [field]: { from: was, to: is } }
      const summary = field === 'salary' && was !== is ? 'Corrected a salary record' : 'Updated compensation record'
      await scope.sql.transaction([
        scope.sql`UPDATE compensation_records SET kind = ${body.kind}::companyfollo_compensation_kind,
          amount = ${amount}, currency = ${body.currency}::companyfollo_currency,
          effective_from = ${body.date}::date, notes = ${notes}
          WHERE id = ${record.id}`,
        scope.sql`INSERT INTO person_activity (person_id, organization_id, actor_membership_id, kind, summary, changes)
          VALUES (${record.person_id}, ${scope.company.organization_id}, ${scope.company.membership_id}, 'changed', ${summary}, ${JSON.stringify(change)}::jsonb)`,
      ])
      return apiJson({ ok: true })
    },
  } },
})
