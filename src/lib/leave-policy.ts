/**
 * The rules for employee leave requests, shared by the server (which enforces them) and the form
 * (which explains them before anything is sent). HR's own recording form is not bound by these.
 */

/**
 * Paid days an employee may take in one calendar month. Unused days do not carry over. The first leave of a month
 * takes it automatically, so once any leave (paid or not) is approved or waiting, no further paid day is offered.
 */
export const MONTHLY_PAID_DAYS = 1
/** More than this many work-from-home days in a month counts as "a lot". */
export const WFH_WARNING_DAYS = 4
export const MIN_REASON_LENGTH = 20

export const WFH_QUESTIONS = [
  { key: 'work', kind: 'text', label: 'What will you be working on?', placeholder: 'Tasks or deliverables for these days', min: 10 },
  { key: 'availability', kind: 'text', label: 'When and how can the team reach you?', placeholder: 'Hours, phone, chat, meetings you will join', min: 5 },
  // Answered with a switch: "Yes" or "No".
  { key: 'setup', kind: 'switch', label: 'Is your internet, power and equipment ready?', placeholder: '', min: 0 },
  // "No", or "Yes: " followed by what needs them.
  { key: 'office', kind: 'yesno', label: 'Does anything need you in the office?', placeholder: 'What needs you, and who covers it?', min: 3 },
] as const

export const OFFICE_YES = 'Yes: '

export function wfhAnswerValid(question: (typeof WFH_QUESTIONS)[number], answer: string) {
  if (question.kind === 'switch') return answer === 'Yes' || answer === 'No'
  if (question.kind === 'yesno') return answer === 'No' || (answer.startsWith(OFFICE_YES) && answer.slice(OFFICE_YES.length).trim().length >= question.min)
  return answer.trim().length >= question.min
}

export type WfhAnswers = Record<(typeof WFH_QUESTIONS)[number]['key'], string>
export type PayChoice = 'paid' | 'unpaid'
/** `waived` marks unpaid leave the owner or HR decided not to deduct. */
export type RequestDetails = { sick?: boolean; wfh?: WfhAnswers; waived?: { at: string } | null }

type CountedLeave = { start_date: string; end_date: string; duration_days: string | number; status: string; policy_category: string }

/** Days of one leave row that fall in a month ("YYYY-MM"). A row spanning months is split by working day. */
export function daysInMonth(leave: CountedLeave, month: string, workingDays: number[], holidays: Set<string>) {
  if (leave.start_date.slice(0, 7) === month && leave.end_date.slice(0, 7) === month) return Number(leave.duration_days)
  if (leave.start_date.slice(0, 7) > month || leave.end_date.slice(0, 7) < month) return 0
  return workingDatesBetween(leave.start_date, leave.end_date, workingDays, holidays).filter((date) => date.startsWith(month)).length
}

export function workingDatesBetween(start: string, end: string, workingDays: number[], holidays: Set<string>) {
  const dates: string[] = []
  const last = Date.parse(`${end}T00:00:00Z`)
  for (let ms = Date.parse(`${start}T00:00:00Z`); ms <= last; ms += 86400000) {
    const day = new Date(ms)
    const date = day.toISOString().slice(0, 10)
    if (workingDays.includes(day.getUTCDay()) && !holidays.has(date)) dates.push(date)
  }
  return dates
}

export function monthUsage(leave: CountedLeave[], month: string, workingDays: number[], holidays: Set<string>) {
  const total = (category: string, status: string) => leave
    .filter((item) => item.policy_category === category && item.status === status)
    .reduce((sum, item) => sum + daysInMonth(item, month, workingDays, holidays), 0)
  const paidUsed = total('paid', 'approved')
  const paidPending = total('paid', 'pending')
  const unpaid = total('unpaid', 'approved')
  const unpaidPending = total('unpaid', 'pending')
  return {
    paidUsed, paidPending,
    paidLeft: unpaid + unpaidPending > 0 ? 0 : Math.max(0, MONTHLY_PAID_DAYS - paidUsed - paidPending),
    unpaid, unpaidPending,
    wfh: total('wfh', 'approved'), wfhPending: total('wfh', 'pending'),
  }
}

export type Segment = { start: string; end: string; days: number; pay: 'paid' | 'unpaid' }

/**
 * Splits requested working days into paid and unpaid runs. With `usePaid`, each month's remaining paid
 * allowance goes to its earliest requested days and everything after it is unpaid.
 */
export function splitLeave(dates: string[], halfDay: boolean, usePaid: boolean, paidLeft: (month: string) => number): Segment[] {
  const remaining = new Map<string, number>()
  const segments: Segment[] = []
  for (const date of dates) {
    const month = date.slice(0, 7)
    const size = halfDay ? 0.5 : 1
    const left = remaining.get(month) ?? paidLeft(month)
    const pay = usePaid && left >= size ? 'paid' : 'unpaid'
    remaining.set(month, pay === 'paid' ? left - size : left)
    const previous = segments.at(-1)
    if (previous && previous.pay === pay && previous.end.slice(0, 7) === month) {
      previous.end = date
      previous.days += size
    } else segments.push({ start: date, end: date, days: size, pay })
  }
  return segments
}

export function paidStatusLabel(usage: { paidUsed: number; paidPending: number; paidLeft: number }) {
  const parts = [usage.paidUsed ? `${usage.paidUsed} paid leave done` : '', usage.paidPending ? `${usage.paidPending} paid leave pending` : ''].filter(Boolean)
  return parts.join(', ') || (usage.paidLeft > 0 ? 'Paid leave not used yet' : 'No paid leave left: leave already taken')
}

export function monthLabel(month: string) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function shiftMonth(month: string, by: number) {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1)).toISOString().slice(0, 7)
}
