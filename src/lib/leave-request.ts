import type { NeonQueryFunction } from '@neondatabase/serverless'
import { leaveBalance } from '#/lib/leave-balance'
import { apiJson, validDate, validUuid } from '#/lib/server-workspace'

type LeaveDates = {
  startDate: string
  endDate: string
  halfDay?: boolean
  reason?: string
}
export type LeaveInput = LeaveDates & { employmentId: string; policyId: string }
export type LeaveChange =
  | (LeaveDates & {
      action: 'updateLeave'
      requestId: string
      policyId: string
    })
  | { action: 'removeLeaveDay'; requestId: string; date: string }

export function dateRange(start: string, end: string) {
  const startMs = Date.parse(`${start}T00:00:00Z`)
  const endMs = Date.parse(`${end}T00:00:00Z`)
  if (!validCalendarDate(start) || !validCalendarDate(end)) return null
  if (endMs < startMs || endMs - startMs > 366 * 86400000) return null
  const dates: string[] = []
  for (let ms = startMs; ms <= endMs; ms += 86400000)
    dates.push(new Date(ms).toISOString().slice(0, 10))
  return dates
}

export function validCalendarDate(date: string) {
  return (
    typeof date === 'string' &&
    validDate(date) &&
    !date.startsWith('0000-') &&
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
  )
}

function countWorkingDates(
  dates: string[],
  workingDays: number[],
  holidays: { date: string }[],
) {
  const excluded = new Set(holidays.map((holiday) => holiday.date))
  const workweek = new Set(workingDays)
  return dates.filter(
    (date) =>
      workweek.has(new Date(`${date}T00:00:00Z`).getUTCDay()) &&
      !excluded.has(date),
  )
}

function leaveReason(reason: unknown) {
  return typeof reason === 'string' ? reason.trim().slice(0, 500) || null : null
}

/**
 * Validates and saves one leave entry. `recorded` entries are past leave entered by HR and saved as approved;
 * everything else is a pending request. Returns an API response either way.
 */
export async function createLeave(
  sql: NeonQueryFunction<false, false>,
  companyId: string,
  membershipId: string,
  body: LeaveInput,
  recorded: boolean,
) {
  if (
    !validUuid(body.employmentId) ||
    !validUuid(body.policyId) ||
    !validDate(body.startDate) ||
    !validDate(body.endDate)
  )
    return apiJson(
      { error: 'Select a person, leave type and valid dates.' },
      400,
    )
  if (body.startDate.slice(0, 4) !== body.endDate.slice(0, 4))
    return apiJson({ error: 'Split requests that cross calendar years.' }, 400)
  const dates = dateRange(body.startDate, body.endDate)
  if (!dates)
    return apiJson({ error: 'Date range must be within one year.' }, 400)
  if (recorded && body.endDate > new Date().toISOString().slice(0, 10))
    return apiJson(
      {
        error:
          'Recorded leave must have already happened. Use a request for future dates.',
      },
      400,
    )
  const [employment, policy, holidays, company] = await Promise.all([
    sql`SELECT id, start_date::text AS start_date FROM employments WHERE id = ${body.employmentId}::uuid AND company_id = ${companyId} AND status <> 'ended'`,
    sql`SELECT id, allow_half_days FROM leave_policies WHERE id = ${body.policyId}::uuid AND company_id = ${companyId}`,
    sql`SELECT holiday_date::text AS date FROM holidays WHERE company_id = ${companyId} AND holiday_date BETWEEN ${body.startDate}::date AND ${body.endDate}::date`,
    sql`SELECT working_days FROM companies WHERE id = ${companyId}`,
  ])
  if (!employment.length || !policy.length)
    return apiJson({ error: 'Person or leave type not found.' }, 404)
  if (body.startDate < String(employment[0].start_date))
    return apiJson(
      { error: 'Leave cannot start before the joining date.' },
      400,
    )
  const workdays = countWorkingDates(
    dates,
    company.at(0)?.working_days ?? [1, 2, 3, 4, 5, 6],
    holidays.map((row) => ({ date: String(row.date) })),
  ).length
  if (!workdays)
    return apiJson({ error: 'This period has no working days.' }, 400)
  if (
    body.halfDay &&
    (!policy[0].allow_half_days || workdays !== 1 || dates.length !== 1)
  )
    return apiJson(
      {
        error:
          'Half-days need a leave type that allows them and a single working day.',
      },
      400,
    )
  const duration = body.halfDay ? 0.5 : workdays
  const overlapping = await sql`SELECT id FROM leave_requests
    WHERE employment_id = ${body.employmentId}::uuid AND status IN ('pending', 'approved')
    AND start_date <= ${body.endDate}::date AND end_date >= ${body.startDate}::date LIMIT 1`
  if (overlapping.length)
    return apiJson({ error: 'There is already leave during these dates.' }, 409)
  const [created] = await sql`
    INSERT INTO leave_requests (employment_id, leave_policy_id, start_date, end_date, duration_days, reason, status, entry_type, created_by_membership_id, reviewed_by_membership_id, reviewed_at)
    VALUES (${body.employmentId}::uuid, ${body.policyId}::uuid, ${body.startDate}::date, ${body.endDate}::date, ${duration}, ${leaveReason(body.reason)},
      ${recorded ? 'approved' : 'pending'}::companyfollo_leave_request_status, ${recorded ? 'recorded' : 'request'}, ${membershipId}::uuid,
      ${recorded ? membershipId : null}::uuid, ${recorded ? new Date().toISOString() : null}::timestamptz) RETURNING id
  `
  return apiJson({ id: created.id }, 201)
}

export async function changeLeave(
  sql: NeonQueryFunction<false, false>,
  companyId: string,
  change: LeaveChange,
) {
  if (!validUuid(change.requestId))
    return apiJson({ error: 'Leave not found.' }, 404)
  const target = (
    await sql`
    SELECT r.id, r.xmin::text AS revision, r.employment_id, r.leave_policy_id,
      r.start_date::text AS start_date, r.end_date::text AS end_date,
      r.status, r.entry_type, r.duration_days, e.start_date::text AS joined, c.working_days
    FROM leave_requests r
    JOIN employments e ON e.id = r.employment_id
    JOIN companies c ON c.id = e.company_id
    WHERE r.id = ${change.requestId}::uuid AND e.company_id = ${companyId}
  `
  ).at(0)
  if (!target) return apiJson({ error: 'Leave not found.' }, 404)
  if (target.status !== 'pending' && target.status !== 'approved') {
    return apiJson(
      { error: 'Only pending or approved leave can be edited.' },
      409,
    )
  }

  if (change.action === 'removeLeaveDay') {
    const dates = dateRange(String(target.start_date), String(target.end_date))
    if (
      target.status !== 'approved' ||
      !dates?.includes(change.date) ||
      dates.length === 1
    ) {
      return apiJson(
        { error: 'Choose a day within an approved multi-day booking.' },
        400,
      )
    }
    const working = await getWorkingDates(
      sql,
      companyId,
      dates,
      target.working_days,
    )
    if (!working.includes(change.date))
      return apiJson({ error: 'No leave is counted on this date.' }, 400)
    const before = working.filter((date) => date < change.date)
    const after = working.filter((date) => date > change.date)
    const first = before.length ? before : after
    const second = before.length && after.length ? after : []
    // A changed work schedule can alter old bookings. Use the edit form to resolve those explicitly.
    if (
      !first.length ||
      first.length + second.length !== Number(target.duration_days) - 1
    ) {
      return apiJson(
        {
          error:
            'The working schedule has changed. Edit the booking dates or cancel the booking instead.',
        },
        409,
      )
    }
    const updated = (
      await sql`
      WITH shortened AS (
        UPDATE leave_requests
        SET start_date = ${first[0]}::date, end_date = ${first.at(-1)}::date, duration_days = ${first.length}
        WHERE id = ${target.id}::uuid AND xmin::text = ${target.revision}
        RETURNING *
      ), remainder AS (
        INSERT INTO leave_requests (
          employment_id, leave_policy_id, start_date, end_date,
          duration_days, reason, status, entry_type, created_by_membership_id,
          reviewed_by_membership_id, reviewed_at, created_at, request_group_id, details
        )
        SELECT employment_id, leave_policy_id, ${second[0] ?? null}::date, ${second.at(-1) ?? null}::date,
          ${second.length}, reason, status, entry_type, created_by_membership_id,
          reviewed_by_membership_id, reviewed_at, created_at, request_group_id, details
        FROM shortened WHERE ${second.length}::int > 0
      )
      SELECT id FROM shortened
    `
    ).at(0)
    return updated ? apiJson({ ok: true }) : changedLeave()
  }

  const { policyId, startDate, endDate, halfDay, reason } = change
  if (
    !validUuid(policyId) ||
    !validCalendarDate(startDate) ||
    !validCalendarDate(endDate)
  ) {
    return apiJson({ error: 'Select a leave type and valid dates.' }, 400)
  }
  if (startDate.slice(0, 4) !== endDate.slice(0, 4))
    return apiJson({ error: 'Split requests that cross calendar years.' }, 400)
  const dates = dateRange(startDate, endDate)
  if (!dates)
    return apiJson(
      { error: 'The end date must be on or after the start date.' },
      400,
    )
  if (startDate < target.joined)
    return apiJson(
      { error: 'Leave cannot start before the joining date.' },
      400,
    )
  if (
    target.entry_type === 'recorded' &&
    endDate > new Date().toISOString().slice(0, 10)
  ) {
    return apiJson({ error: 'Recorded leave must have already happened.' }, 400)
  }
  const [policies, working] = await Promise.all([
    sql`SELECT id, category, allow_half_days, annual_allowance, accrues, carry_forward_limit,
      created_at::text AS created_at FROM leave_policies WHERE id = ${policyId}::uuid AND company_id = ${companyId}`,
    getWorkingDates(sql, companyId, dates, target.working_days),
  ])
  const policy = policies.at(0)
  if (!policy) return apiJson({ error: 'Leave type not found.' }, 404)
  if (!working.length)
    return apiJson({ error: 'This period has no working days.' }, 400)
  if (halfDay && (!policy.allow_half_days || dates.length !== 1)) {
    return apiJson(
      {
        error:
          'Half-days need a leave type that allows them and a single working day.',
      },
      400,
    )
  }
  const duration = halfDay ? 0.5 : working.length
  const increasesUsage =
    policyId !== target.leave_policy_id ||
    startDate.slice(0, 4) !== String(target.start_date).slice(0, 4) ||
    duration > Number(target.duration_days) ||
    startDate < target.start_date
  if (
    target.status === 'approved' &&
    policy.category === 'paid' &&
    increasesUsage
  ) {
    const usage = await sql`
      SELECT start_date::text AS start_date, duration_days FROM leave_requests
      WHERE employment_id = ${target.employment_id}::uuid AND leave_policy_id = ${policyId}::uuid
        AND status = 'approved' AND id <> ${target.id}::uuid
    `
    const balance = leaveBalance(
      policy as Parameters<typeof leaveBalance>[0],
      String(target.joined),
      usage as Parameters<typeof leaveBalance>[2],
      startDate,
    )
    if (duration > balance.available + 0.001) {
      return apiJson(
        {
          error: `Not enough paid leave available (${Math.max(0, balance.available).toFixed(1)} days).`,
        },
        409,
      )
    }
  }

  const updated = (
    await sql`
    UPDATE leave_requests r
    SET leave_policy_id = ${policyId}::uuid, start_date = ${startDate}::date, end_date = ${endDate}::date,
      duration_days = ${duration}, reason = ${leaveReason(reason)}
    WHERE r.id = ${target.id}::uuid AND r.xmin::text = ${target.revision}
      AND NOT EXISTS (
        SELECT 1 FROM leave_requests other
        WHERE other.employment_id = r.employment_id AND other.id <> r.id AND other.status IN ('pending', 'approved')
          AND other.start_date <= ${endDate}::date AND other.end_date >= ${startDate}::date
      )
    RETURNING r.id
  `
  ).at(0)
  return updated
    ? apiJson({ ok: true })
    : apiJson(
        {
          error:
            'The booking changed or overlaps existing leave. Refresh and check the dates.',
        },
        409,
      )
}

async function getWorkingDates(
  sql: NeonQueryFunction<false, false>,
  companyId: string,
  dates: string[],
  workingDays: number[],
) {
  const holidays = await sql`SELECT holiday_date::text AS date FROM holidays
    WHERE company_id = ${companyId} AND holiday_date BETWEEN ${dates[0]}::date AND ${dates.at(-1)}::date`
  return countWorkingDates(
    dates,
    workingDays,
    holidays.map((row) => ({ date: String(row.date) })),
  )
}

function changedLeave() {
  return apiJson({ error: 'The booking changed. Refresh and try again.' }, 409)
}
