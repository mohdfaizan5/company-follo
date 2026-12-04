import { validCalendarDate, dateRange } from '#/lib/leave-request'
import {
  MIN_REASON_LENGTH, MONTHLY_PAID_DAYS, WFH_QUESTIONS, monthLabel, monthUsage, splitLeave, wfhAnswerValid, workingDatesBetween,
} from '#/lib/leave-policy'
import type { RequestDetails, Segment, WfhAnswers } from '#/lib/leave-policy'
import { apiJson } from '#/lib/server-workspace'
import type { requireMember } from '#/lib/server-workspace'

export type Member = Exclude<Awaited<ReturnType<typeof requireMember>>, { error: Response }>

/** The person record is linked through the invitation they accepted, or failing that their work email. */
export async function findPerson({ sql, company, userId, email }: Member) {
  return (await sql`
    SELECT p.id, p.first_name, p.last_name, p.work_email, p.personal_email, p.phone_number, p.address, p.avatar_url,
           e.id AS employment_id, e.title, e.department, e.level, e.start_date::text AS start_date
    FROM people p
    JOIN employments e ON e.person_id = p.id AND e.company_id = ${company.company_id} AND e.status <> 'ended'
    WHERE p.organization_id = ${company.organization_id} AND (
      p.id IN (SELECT person_id FROM person_invitations WHERE accepted_by_user_id = ${userId})
      OR lower(p.work_email) = lower(${email})
    )
    ORDER BY (p.id IN (SELECT person_id FROM person_invitations WHERE accepted_by_user_id = ${userId})) DESC
    LIMIT 1`).at(0) ?? null
}

export type EmployeeRequest = {
  type?: 'leave' | 'wfh'
  pay?: 'paid' | 'unpaid'
  sick?: boolean
  startDate?: string
  endDate?: string
  halfDay?: boolean
  reason?: string
  wfh?: Partial<WfhAnswers>
  /** Unpaid days the employee was shown and accepted. The server refuses to deduct more than this. */
  acceptedUnpaidDays?: number
}

/** The policy employee requests are filed under. Employees never choose one of HR's leave types. */
async function employeePolicy(sql: Member['sql'], companyId: string, category: 'paid' | 'unpaid' | 'wfh') {
  // Paid days need their own policy, so the one-a-month rule never mixes with HR's annual allowances.
  if (category !== 'paid') {
    const existing = (await sql`SELECT id FROM leave_policies WHERE company_id = ${companyId} AND category = ${category}
      ORDER BY (system_key IS NOT NULL) DESC, created_at LIMIT 1`).at(0)
    if (existing) return String(existing.id)
  }
  const policy = {
    paid: { key: 'monthly_paid', name: 'Monthly paid leave', annual: MONTHLY_PAID_DAYS * 12, accrues: true, perMonth: MONTHLY_PAID_DAYS },
    unpaid: { key: 'unpaid', name: 'Unpaid leave', annual: 0, accrues: false, perMonth: null },
    wfh: { key: 'wfh', name: 'Work from home', annual: 0, accrues: false, perMonth: null },
  }[category]
  const [saved] = await sql`
    INSERT INTO leave_policies (company_id, name, category, annual_allowance, accrues, accrual_per_month, carry_forward_limit, allow_half_days, system_key)
    VALUES (${companyId}, ${policy.name}, ${category}, ${policy.annual}, ${policy.accrues}, ${policy.perMonth}, 0, true, ${policy.key})
    ON CONFLICT (company_id, system_key) WHERE system_key IS NOT NULL DO UPDATE SET category = EXCLUDED.category
    RETURNING id`
  return String(saved.id)
}

const text = (value: unknown, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : ''

export async function submitEmployeeRequest(scope: Member, person: Record<string, unknown>, body: EmployeeRequest) {
  const { sql, company } = scope
  const companyId = String(company.company_id)
  const employmentId = String(person.employment_id)
  const startDate = body.startDate ?? ''
  const endDate = body.endDate || startDate
  if (body.type !== 'leave' && body.type !== 'wfh') return apiJson({ error: 'Choose leave or work from home.' }, 400)
  if (body.type === 'leave' && body.pay !== 'paid' && body.pay !== 'unpaid') return apiJson({ error: 'Choose paid or unpaid leave.' }, 400)
  if (!validCalendarDate(startDate) || !validCalendarDate(endDate)) return apiJson({ error: 'Select valid dates.' }, 400)
  if (startDate.slice(0, 4) !== endDate.slice(0, 4)) return apiJson({ error: 'Split requests that cross calendar years.' }, 400)
  const dates = dateRange(startDate, endDate)
  if (!dates) return apiJson({ error: 'The end date must be on or after the start date.' }, 400)
  if (startDate < String(person.start_date)) return apiJson({ error: 'Leave cannot start before your joining date.' }, 400)
  // Reaching further back would let someone spend the paid day of a month that has already closed.
  const earliest = `${new Date().toISOString().slice(0, 7)}-01`
  if (startDate < earliest) return apiJson({ error: 'Requests cannot start before this month. Ask HR to record older leave.' }, 400)

  const reason = text(body.reason)
  const details: RequestDetails = {}
  if (body.type === 'wfh') {
    if (reason.length < MIN_REASON_LENGTH) return apiJson({ error: `Explain why you need to work from home (at least ${MIN_REASON_LENGTH} characters).` }, 400)
    const answers = {} as WfhAnswers
    for (const question of WFH_QUESTIONS) {
      const answer = text(body.wfh?.[question.key])
      if (!wfhAnswerValid(question, answer)) return apiJson({ error: `Answer this: ${question.label}` }, 400)
      answers[question.key] = answer
    }
    details.wfh = answers
  } else {
    if (!reason) return apiJson({ error: 'Add a reason for your request.' }, 400)
    details.sick = body.sick === true
  }

  const holidayRows = await sql`SELECT holiday_date::text AS date FROM holidays
    WHERE company_id = ${companyId} AND holiday_date BETWEEN ${startDate}::date AND ${endDate}::date`
  const holidays = new Set(holidayRows.map((row) => String(row.date)))
  const workingDays = company.working_days as number[]
  const working = workingDatesBetween(startDate, endDate, workingDays, holidays)
  if (!working.length) return apiJson({ error: 'This period has no working days.' }, 400)
  if (body.halfDay && dates.length !== 1) return apiJson({ error: 'A half-day must be a single day.' }, 400)

  let segments: (Omit<Segment, 'pay'> & { pay: 'paid' | 'unpaid' | 'wfh' })[]
  if (body.type === 'wfh') {
    segments = [{ start: startDate, end: endDate, days: body.halfDay ? 0.5 : working.length, pay: 'wfh' }]
  } else {
    const existing = await sql`SELECT r.start_date::text AS start_date, r.end_date::text AS end_date, r.duration_days, r.status, lp.category AS policy_category
      FROM leave_requests r JOIN leave_policies lp ON lp.id = r.leave_policy_id
      WHERE r.employment_id = ${employmentId}::uuid AND r.status IN ('pending', 'approved') AND lp.category IN ('paid', 'unpaid')
        AND r.end_date >= date_trunc('month', ${startDate}::date) AND r.start_date < date_trunc('month', ${endDate}::date) + interval '1 month'`
    const allHolidays = new Set((await sql`SELECT holiday_date::text AS date FROM holidays WHERE company_id = ${companyId}`).map((row) => String(row.date)))
    // The paid day is applied whenever it is still there, whatever was asked for.
    const split = splitLeave(working, Boolean(body.halfDay), true,
      (month) => monthUsage(existing as Parameters<typeof monthUsage>[0], month, workingDays, allHolidays).paidLeft)
    if (body.pay === 'paid' && !split.some((segment) => segment.pay === 'paid')) {
      return apiJson({ error: `Your paid leave for ${monthLabel(startDate.slice(0, 7))} is not available: you already have leave in that month. Request unpaid leave instead.` }, 409)
    }
    segments = split
  }

  const unpaidDays = segments.filter((segment) => segment.pay === 'unpaid').reduce((sum, segment) => sum + segment.days, 0)
  if (unpaidDays > Number(body.acceptedUnpaidDays ?? 0)) {
    return apiJson({ error: `Salary will be deducted for ${unpaidDays} ${unpaidDays === 1 ? 'day' : 'days'}. Confirm that before sending.`, unpaidDays }, 409)
  }

  const policies = new Map<string, string>()
  for (const category of new Set(segments.map((segment) => segment.pay))) policies.set(category, await employeePolicy(sql, companyId, category))
  const rows = JSON.stringify(segments.map((segment) => ({
    policy: policies.get(segment.pay), start_date: segment.start, end_date: segment.end, days: segment.days, paid: segment.pay === 'paid',
  })))
  const groupId = crypto.randomUUID()
  // The lock serialises one person's submissions, so two sent at once cannot both take the same paid day.
  // The checks are repeated inside the insert, which sees whatever the previous holder committed.
  const [, created] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext(${employmentId}))`,
    sql`
      WITH incoming AS (
        SELECT * FROM jsonb_to_recordset(${rows}::jsonb) AS x(policy uuid, start_date date, end_date date, days numeric, paid boolean)
      )
      INSERT INTO leave_requests (employment_id, leave_policy_id, start_date, end_date, duration_days, reason, status, entry_type, created_by_membership_id, request_group_id, details)
      SELECT ${employmentId}::uuid, policy, start_date, end_date, days, ${reason}, 'pending', 'request', ${company.membership_id}::uuid, ${groupId}::uuid, ${JSON.stringify(details)}::jsonb
      FROM incoming
      WHERE NOT EXISTS (
        SELECT 1 FROM leave_requests r WHERE r.employment_id = ${employmentId}::uuid AND r.status IN ('pending', 'approved')
          AND r.start_date <= ${endDate}::date AND r.end_date >= ${startDate}::date
      ) AND NOT EXISTS (
        SELECT 1 FROM incoming i WHERE i.paid AND i.days + COALESCE((
          -- Any unpaid leave in the month counts as the whole allowance gone.
          SELECT SUM(CASE WHEN lp.category = 'paid' THEN r.duration_days ELSE ${MONTHLY_PAID_DAYS} END)
          FROM leave_requests r JOIN leave_policies lp ON lp.id = r.leave_policy_id
          WHERE r.employment_id = ${employmentId}::uuid AND r.status IN ('pending', 'approved') AND lp.category IN ('paid', 'unpaid')
            AND r.end_date >= date_trunc('month', i.start_date) AND r.start_date < date_trunc('month', i.start_date) + interval '1 month'
        ), 0) > ${MONTHLY_PAID_DAYS}
      )
      RETURNING id`,
  ])
  if (!created.length) return apiJson({ error: 'You already have a request for these dates or this paid leave. Refresh and check.' }, 409)
  return apiJson({ id: groupId, unpaidDays }, 201)
}
