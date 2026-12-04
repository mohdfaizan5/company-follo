/**
 * What unpaid leave costs. These are estimates shown to people; CompanyFollo records payments, it does not run payroll.
 *
 * Salary records are monthly amounts that apply from a date. One day's pay is the monthly salary in effect that day
 * divided by the working days in that month (weekly offs and holidays excluded), so a whole month unpaid costs the
 * whole salary.
 */
import { workingDatesBetween } from '#/lib/leave-policy'

export type Currency = 'INR' | 'USD'
export type SalaryRecord = { id: string; amount: string | number; currency: Currency; effective_from: string; created_at: string; notes?: string | null }
export type PayLeave = { id: string; start_date: string; end_date: string; duration_days: string | number; status: string; policy_category: string; details?: { waived?: object | null } | null }
export type PayCalendar = { workingDays: number[]; holidays: Set<string> }

const round = (value: number) => Math.round(value * 100) / 100

export function monthBounds(month: string) {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10)
  return { first: `${month}-01`, last }
}

/** Oldest first; of two records from the same date, the one entered later is the correction and wins. */
export function sortSalaries<T extends SalaryRecord>(salaries: T[]) {
  return [...salaries].sort((a, b) => a.effective_from.localeCompare(b.effective_from) || String(a.created_at).localeCompare(String(b.created_at)))
}

export function salaryOn<T extends SalaryRecord>(salaries: T[], date: string): T | null {
  const sorted = sortSalaries(salaries)
  const current = sorted.filter((record) => record.effective_from <= date).at(-1)
  if (current) return current
  // The first record often starts part-way through the month it was entered in; it covers that whole month.
  const first = sorted.at(0)
  return first && first.effective_from.slice(0, 7) === date.slice(0, 7) ? first : null
}

function dayRate(salaries: SalaryRecord[], date: string, calendar: PayCalendar) {
  const salary = salaryOn(salaries, date)
  if (!salary) return null
  const { first, last } = monthBounds(date.slice(0, 7))
  const count = workingDatesBetween(first, last, calendar.workingDays, calendar.holidays).length
  return count ? Number(salary.amount) / count : null
}

/** Cost of taking these working days unpaid, or null when no salary is on record for them. `size` is 0.5 for a half-day. */
export function costOfDays(salaries: SalaryRecord[], dates: string[], size: number, calendar: PayCalendar) {
  let total = 0
  const currencies = new Set<Currency>()
  for (const date of dates) {
    const rate = dayRate(salaries, date, calendar)
    if (rate === null) return null
    currencies.add(salaryOn(salaries, date)!.currency)
    // Amounts in two currencies cannot be added up.
    if (currencies.size > 1) return null
    total += rate * size
  }
  return round(total)
}

export type DeductionLine<T extends PayLeave> = { leave: T; from: string; to: string; days: number; amount: number | null; pending: boolean; waived: boolean }

export function monthPay<T extends PayLeave>(salaries: SalaryRecord[], leave: T[], month: string, calendar: PayCalendar, joined: string) {
  const { first, last } = monthBounds(month)
  const working = workingDatesBetween(first, last, calendar.workingDays, calendar.holidays)
  const salary = salaryOn(salaries, last)
  // Someone who joins part-way through a month earns only the working days from then on.
  const employed = working.filter((date) => date >= joined)
  const gross = salary && employed.length ? costOfDays(salaries, employed, 1, calendar) : null
  const lines: DeductionLine<T>[] = leave
    .filter((item) => item.policy_category === 'unpaid' && (item.status === 'approved' || item.status === 'pending'))
    .flatMap((item) => {
      const from = item.start_date > first ? item.start_date : first
      const to = item.end_date < last ? item.end_date : last
      if (from > to) return []
      const dates = workingDatesBetween(from, to, calendar.workingDays, calendar.holidays)
      if (!dates.length) return []
      const size = item.start_date === item.end_date ? Number(item.duration_days) : 1
      return [{ leave: item, from, to, days: dates.length * size, amount: costOfDays(salaries, dates, size, calendar), pending: item.status === 'pending', waived: Boolean(item.details?.waived) }]
    })
    .sort((a, b) => a.from.localeCompare(b.from))
  const sum = (pending: boolean) => round(lines.filter((line) => line.pending === pending && !line.waived).reduce((total, line) => total + (line.amount ?? 0), 0))
  const deducted = sum(false)
  const pending = sum(true)
  return {
    salary, gross, lines, deducted, pending,
    net: gross === null ? null : round(Math.max(0, gross - deducted)),
    perDay: salary && working.length ? round(Number(salary.amount) / working.length) : null,
    workingDays: working.length,
  }
}

export function money(amount: string | number, currency: Currency) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(amount))
}

type PayRecord = { kind: string; amount: string | number; currency: Currency; effective_from: string }

/** One compensation record as written into the change history. */
export function describePay({ kind, amount, currency, effective_from }: PayRecord) {
  const date = new Date(`${effective_from.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `${kind === 'salary' ? '' : `${kind} `}${money(amount, currency)} from ${date}`
}

/** History entries that carry pay figures, which only people with payroll access may read. */
export const PAY_CHANGE_FIELDS = ['salary', 'compensation', 'compensation notes']

export function withoutPayChanges<T extends { changes: unknown }>(activity: T[]) {
  return activity.flatMap((entry) => {
    const fields = Object.entries((entry.changes ?? {}) as Record<string, unknown>)
    const kept = fields.filter(([field]) => !PAY_CHANGE_FIELDS.includes(field))
    if (kept.length === fields.length) return [entry]
    return kept.length ? [{ ...entry, changes: Object.fromEntries(kept) }] : []
  })
}
