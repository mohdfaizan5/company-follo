import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { DeductionMeter } from '#/components/deduction-meter'
import { formatDay, formatRange } from '#/components/time-off-calendar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from '#/components/ui/frame'
import { monthLabel } from '#/lib/leave-policy'
import { money, monthBounds, monthPay, salaryOn } from '#/lib/pay'
import { useWorkspace } from '#/lib/workspace-client'
import type { Me } from '#/routes/dashboard/me'

export type PayData = Pick<Me, 'leave' | 'payments' | 'salaries'> & {
  company: Pick<Me['company'], 'currency' | 'working_days'>
  holidays: { date: string }[]
  person: { id: string; start_date: string } | null
}

/** Present when someone who manages pay is looking at another person. */
export type PayManager = {
  canWrite: boolean
  busy: boolean
  onWaive: (leaveId: string, waive: boolean) => void
  salaryAction?: ReactNode
}

export function payCalendar(data: PayData) {
  return {
    workingDays: data.company.working_days,
    holidays: new Set(data.holidays.map((holiday) => holiday.date)),
  }
}

export function payFor(data: PayData, month: string) {
  return monthPay(
    data.salaries,
    data.leave,
    month,
    payCalendar(data),
    data.person?.start_date ?? '',
  )
}

/** One month's money for a person: what was paid, what is deducted and which leave caused it. */
export function MonthPay({
  data,
  month,
  manager,
  controls,
}: {
  data: PayData
  month: string
  manager?: PayManager
  controls?: ReactNode
}) {
  if (!data.person) return null
  const pay = payFor(data, month)
  const { first, last } = monthBounds(month)
  const currency = pay.salary?.currency ?? data.company.currency
  // Without an explicit period, a payment belongs to the month it was made in.
  const payments = data.payments.flatMap((payment) => {
    const anchor = (payment.paid_on ?? payment.created_at.slice(0, 10)).slice(
      0,
      7,
    )
    const start = payment.period_start ?? `${anchor}-01`
    const end = payment.period_end ?? monthBounds(anchor).last
    return start <= last && end >= first ? [{ ...payment, start, end }] : []
  })
  const paid = payments.filter((payment) => payment.status === 'paid')
  const paidText = [...new Set(paid.map((payment) => payment.currency))]
    .map((code) =>
      money(
        paid
          .filter((payment) => payment.currency === code)
          .reduce((sum, payment) => sum + Number(payment.amount), 0),
        code,
      ),
    )
    .join(' + ')
  const changed =
    salaryOn(data.salaries, first)?.id !== pay.salary?.id &&
    Boolean(salaryOn(data.salaries, first))
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>
          {manager ? 'Pay and deductions' : 'My pay'} · {monthLabel(month)}
        </FrameTitle>
        <FrameDescription>
          Deductions are estimates from salary and unpaid leave. Payments are
          what has been recorded.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-5 text-sm">
        {controls}
        {pay.gross !== null ? (
          <DeductionMeter
            key={month}
            gross={pay.gross}
            deducted={pay.deducted}
            atRisk={pay.pending}
            currency={currency}
            label={
              pay.pending
                ? 'Estimated pay if pending leave is approved'
                : 'Estimated pay after deductions'
            }
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2.5">
            {data.person.start_date > last ? (
              <p className="text-muted-foreground">
                {manager
                  ? 'Not yet joined in this month.'
                  : 'You had not joined yet.'}
              </p>
            ) : pay.salary ? (
              <p className="text-muted-foreground">
                The amount cannot be worked out for this month. Check the salary
                records.
              </p>
            ) : (
              <>
                <p className="text-muted-foreground">
                  No salary is on record for this month, so deductions cannot be
                  shown in money.{manager ? '' : ' The owner or HR can add it.'}
                </p>
                {manager ? (
                  manager.salaryAction
                ) : (
                  <ManageLink personId={data.person.id}>Add salary</ManageLink>
                )}
              </>
            )}
          </div>
        )}

        <div className="rounded-lg border px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {paid.length ? (
                <>
                  {manager ? 'Paid' : 'Paid to you'}:{' '}
                  <span className="tabular-nums">{paidText}</span>
                </>
              ) : (
                'No payment recorded as paid for this month yet.'
              )}
            </p>
            {manager && (
              <Button
                size="xs"
                variant="outline"
                render={
                  <Link
                    to="/dashboard/finance"
                    search={{ view: 'payments', person: data.person.id }}
                  />
                }
              >
                Add or remove payments
              </Button>
            )}
          </div>
          {payments.map((payment) => (
            <p
              key={payment.id}
              className="mt-1 flex flex-wrap items-center gap-2 text-muted-foreground tabular-nums"
            >
              <span>
                {money(payment.amount, payment.currency)} for{' '}
                {formatRange(payment.start, payment.end)}
                {payment.paid_on
                  ? `, paid ${formatDay(payment.paid_on, true)}`
                  : ''}
              </span>
              {payment.status === 'paid' ? (
                <Badge variant="success">Paid</Badge>
              ) : (
                <Badge variant="info">Scheduled</Badge>
              )}
              {payment.notes && (
                <span className="w-full break-words text-xs">
                  {payment.notes}
                </span>
              )}
            </p>
          ))}
        </div>

        <div>
          <p className="mb-1 font-medium">
            {manager ? 'Deductions' : 'Why money is deducted'}
          </p>
          {pay.lines.length ? (
            <ul className="divide-y">
              {pay.lines.map((line) => (
                <li
                  key={line.leave.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block tabular-nums">
                      {line.leave.details?.sick
                        ? 'Unpaid sick leave'
                        : 'Unpaid leave'}{' '}
                      · {formatRange(line.from, line.to)} · {line.days}{' '}
                      {line.days === 1 ? 'day' : 'days'}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {line.leave.reason || 'No reason given'}
                    </span>
                  </span>
                  {line.waived ? (
                    <Badge variant="outline">Not deducted</Badge>
                  ) : line.pending ? (
                    <Badge variant="warning">If approved</Badge>
                  ) : (
                    <Badge variant="error">Deducted</Badge>
                  )}
                  {line.amount !== null && (
                    <span
                      className={
                        line.waived
                          ? 'tabular-nums text-muted-foreground line-through'
                          : line.pending
                            ? 'font-medium tabular-nums text-amber-600 dark:text-amber-400'
                            : 'font-medium tabular-nums text-destructive'
                      }
                    >
                      −{money(line.amount, currency)}
                    </span>
                  )}
                  <Button
                    size="xs"
                    variant="outline"
                    render={
                      <Link
                        to="/dashboard/leave/$requestId"
                        params={{
                          requestId:
                            line.leave.request_group_id ?? line.leave.id,
                        }}
                      />
                    }
                  >
                    Open
                  </Button>
                  {manager?.canWrite && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={manager.busy}
                      onClick={() =>
                        manager.onWaive(line.leave.id, !line.waived)
                      }
                    >
                      {line.waived ? 'Deduct again' : 'Remove deduction'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">
              Nothing is deducted: no unpaid leave in {monthLabel(month)}.
            </p>
          )}
        </div>

        {pay.perDay !== null && (
          <p className="text-xs text-muted-foreground">
            One day is {money(pay.perDay, currency)}: monthly salary{' '}
            {money(pay.salary!.amount, currency)} ÷ {pay.workingDays} working
            days in {monthLabel(month)}.
            {changed
              ? ' The salary changed during this month; each day uses the salary in effect on it.'
              : ''}
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

/** Shown on someone's own page only when they are also allowed to manage pay, such as the owner. */
function ManageLink({
  personId,
  children,
}: {
  personId: string
  children: ReactNode
}) {
  const { data: workspace } = useWorkspace(true)
  if (
    !workspace?.permissions.payroll.write ||
    !workspace.permissions.people.read
  )
    return null
  return (
    <Button
      size="sm"
      variant="outline"
      render={
        <Link to="/dashboard/people/$personId/records" params={{ personId }} />
      }
    >
      {children}
    </Button>
  )
}
