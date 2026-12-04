import { expect, test } from 'bun:test'
import { costOfDays, describePay, monthPay, salaryOn, withoutPayChanges } from './pay'
import type { PayLeave, SalaryRecord } from './pay'
import { monthUsage } from './leave-policy'

const salary = (amount: number, from: string, created = from): SalaryRecord => ({ id: `${amount}-${created}`, amount, currency: 'INR', effective_from: from, created_at: created })
// December 2026 with Monday–Friday weeks and one holiday has 22 working days.
const calendar = { workingDays: [1, 2, 3, 4, 5], holidays: new Set(['2026-12-25']) }
const unpaid = (start: string, end: string, days: number, status = 'approved'): PayLeave => ({ id: start, start_date: start, end_date: end, duration_days: days, status, policy_category: 'unpaid' })

test('uses the salary in effect on the date, and the later entry of two from the same date', () => {
  const records = [salary(40000, '2026-01-01'), salary(50000, '2026-12-15'), salary(52000, '2026-12-15', '2026-12-16')]
  expect(salaryOn(records, '2026-12-14')?.amount).toBe(40000)
  expect(salaryOn(records, '2026-12-15')?.amount).toBe(52000)
  expect(salaryOn(records, '2025-12-31')).toBeNull()
})

test('a first record entered mid-month covers that month but not earlier ones', () => {
  const records = [salary(44000, '2026-12-10')]
  expect(salaryOn(records, '2026-12-01')?.amount).toBe(44000)
  expect(salaryOn(records, '2026-11-30')).toBeNull()
})

test('deducts per working day and splits approved from pending', () => {
  const pay = monthPay([salary(44000, '2026-01-01')], [
    unpaid('2026-12-07', '2026-12-08', 2),
    unpaid('2026-12-14', '2026-12-14', 0.5),
    unpaid('2026-12-21', '2026-12-21', 1, 'pending'),
    unpaid('2026-12-28', '2026-12-28', 1, 'declined'),
    { ...unpaid('2026-12-01', '2026-12-01', 1), policy_category: 'paid' },
  ], '2026-12', calendar, '2020-01-01')
  expect(pay.perDay).toBe(2000)
  expect(pay.gross).toBe(44000)
  expect(pay.deducted).toBe(5000)
  expect(pay.pending).toBe(2000)
  expect(pay.net).toBe(39000)
})

test('a whole month unpaid costs the whole salary, across weekends and holidays', () => {
  const pay = monthPay([salary(44000, '2026-01-01')], [unpaid('2026-11-30', '2026-12-31', 24)], '2026-12', calendar, '2020-01-01')
  expect(pay.deducted).toBe(44000)
  expect(pay.net).toBe(0)
})

test('prorates a mid-month raise and a mid-month joiner', () => {
  const raise = monthPay([salary(22000, '2026-01-01'), salary(44000, '2026-12-16')], [], '2026-12', calendar, '2020-01-01')
  expect(raise.gross).toBe(11 * 1000 + 11 * 2000)
  expect(monthPay([salary(44000, '2026-12-16')], [], '2026-12', calendar, '2026-12-16').gross).toBe(22000)
})

test('gives no figure when no salary is on record', () => {
  expect(costOfDays([], ['2026-12-07'], 1, calendar)).toBeNull()
  const pay = monthPay([], [unpaid('2026-12-07', '2026-12-07', 1)], '2026-12', calendar, '2020-01-01')
  expect(pay.gross).toBeNull()
  expect(pay.lines[0].amount).toBeNull()
})

test('hides pay figures from history for people without payroll access', () => {
  expect(withoutPayChanges<{ id: number; changes: object }>([
    { id: 1, changes: { salary: { from: null, to: describePay({ kind: 'salary', amount: 1, currency: 'INR', effective_from: '2026-12-01' }) } } },
    { id: 2, changes: { title: { from: 'a', to: 'b' }, compensation: { to: 'secret' } } },
    { id: 3, changes: {} },
  ])).toEqual([{ id: 2, changes: { title: { from: 'a', to: 'b' } } }, { id: 3, changes: {} }])
})

test('leave marked as not deducted is listed but costs nothing', () => {
  const pay = monthPay([salary(44000, '2026-01-01')], [{ ...unpaid('2026-12-07', '2026-12-07', 1), details: { waived: { at: 'x' } } }, unpaid('2026-12-08', '2026-12-08', 1)], '2026-12', calendar, '2020-01-01')
  expect(pay.lines.map((line) => line.waived)).toEqual([true, false])
  expect(pay.deducted).toBe(2000)
  expect(pay.net).toBe(42000)
})

test('any leave in a month uses up the paid day', () => {
  const usage = (rows: PayLeave[]) => monthUsage(rows, '2026-12', calendar.workingDays, calendar.holidays)
  expect(usage([]).paidLeft).toBe(1)
  expect(usage([unpaid('2026-12-07', '2026-12-07', 1, 'pending')]).paidLeft).toBe(0)
  expect(usage([unpaid('2026-12-07', '2026-12-07', 1, 'declined')]).paidLeft).toBe(1)
  expect(usage([{ ...unpaid('2026-12-07', '2026-12-07', 0.5), policy_category: 'paid' }]).paidLeft).toBe(0.5)
})
