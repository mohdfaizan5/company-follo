import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { CalendarDays, Plus } from 'lucide-react'
import { DashboardPage } from '#/components/dashboard-page'
import { EmptyState } from '#/components/empty-state'
import { LeaveType, RequestDialog, StatusBadge, days, useMeAction } from '#/components/my-leave'
import { MonthPay } from '#/components/month-pay'
import { CalendarSkeleton } from '#/components/page-skeletons'
import { TimeOffCalendar, formatDay, formatRange, holidayStyle } from '#/components/time-off-calendar'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '#/components/ui/card'
import { monthLabel, monthUsage, paidStatusLabel } from '#/lib/leave-policy'
import { cn } from '#/lib/utils'
import { meQueryOptions } from '#/routes/dashboard/me'
import { appToast } from '#/lib/toast'
import type { Me } from '#/routes/dashboard/me'

/** A person's own calendar: company holidays and their own leave, read-only, plus requesting time off. */
export const Route = createFileRoute('/dashboard/my-calendar')({
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    void context.queryClient.prefetchQuery(meQueryOptions)
  },
  component: MyCalendarPage,
})

function MyCalendarPage() {
  const me = useQuery(meQueryOptions)
  const [requesting, setRequesting] = useState(false)
  const data = me.data
  const [viewed, setViewed] = useState<string | null>(null)
  return (
    <DashboardPage
      title="Calendar"
      description="Company holidays and your time off."
      skeleton="calendar"
      wide
      actions={data?.person ? <Button onClick={() => setRequesting(true)}><Plus data-icon="inline-start" />Request leave</Button> : undefined}
    >
      {me.isPending && <CalendarSkeleton />}
      {me.isError && <p className="text-sm text-destructive">{me.error.message}</p>}
      {data && <>
        <div className="grid gap-5 xl:grid-cols-[1fr_300px]">
          <div className="min-w-0">
            <TimeOffCalendar
              holidays={data.holidays}
              requests={data.person ? data.leave.map((leave) => ({ ...leave, first_name: 'You', last_name: null })) : []}
              today={data.today}
              workingDays={data.company.working_days}
              onMonthChange={setViewed}
            />
          </div>
          <div className="flex flex-col gap-5">
            <Balances data={data} />
            <Holidays data={data} />
          </div>
        </div>
        {data.person && <div className="mt-8"><MonthPay data={data} month={viewed ?? data.today.slice(0, 7)} /></div>}
        <MyRequests data={data} />
        {requesting && <RequestDialog data={data} onClose={() => setRequesting(false)} />}
      </>}
    </DashboardPage>
  )
}

function Balances({ data }: { data: Me }) {
  if (!data.person) return null
  const month = data.today.slice(0, 7)
  const usage = monthUsage(data.leave, month, data.company.working_days, new Set(data.holidays.map((holiday) => holiday.date)))
  return (
    <Card>
      <CardHeader><CardTitle>Paid leave</CardTitle><CardDescription>{monthLabel(month)}</CardDescription></CardHeader>
      <CardContent className="text-sm font-semibold">{usage.paidLeft > 0 ? `${usage.paidLeft} paid day available` : paidStatusLabel(usage)}</CardContent>
    </Card>
  )
}

function Holidays({ data }: { data: Me }) {
  const upcoming = data.holidays.filter((holiday) => holiday.date >= data.today).slice(0, 6)
  return (
    <Card>
      <CardHeader><CardTitle>Upcoming holidays</CardTitle></CardHeader>
      <CardContent>
        {upcoming.length ? upcoming.map((holiday) => (
          <div key={holiday.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className={cn('w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-medium tabular-nums', holidayStyle.chip)}>{formatDay(holiday.date)}</span>
            <span className="min-w-0 flex-1 truncate">{holiday.name}</span>
          </div>
        )) : <p className="text-sm text-muted-foreground">No more holidays this year.</p>}
      </CardContent>
    </Card>
  )
}

function MyRequests({ data }: { data: Me }) {
  const cancel = useMeAction()
  const upcoming = data.leave.filter((leave) => leave.end_date >= data.today || leave.status === 'pending')
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-base font-semibold">Your requests</h2>
      {upcoming.length ? (
        <div className="divide-y rounded-xl border bg-card">
          {upcoming.map((leave) => {
            return (
              <div key={leave.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <LeaveType category={leave.policy_category} details={leave.details} />
                <span className="tabular-nums">{formatRange(leave.start_date, leave.end_date)}</span>
                <span className="text-muted-foreground tabular-nums">{days(Number(leave.duration_days))}</span>
                {leave.reason && <span className="min-w-0 flex-1 truncate text-muted-foreground">{leave.reason}</span>}
                <span className="ml-auto flex items-center gap-2">
                  <StatusBadge status={leave.status} />
                  {leave.status === 'pending' && <Button size="xs" variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate({ action: 'cancelRequest', requestId: leave.request_group_id ?? leave.id }, { onSuccess: () => appToast.info('Request cancelled') })}>Cancel</Button>}
                </span>
              </div>
            )
          })}
        </div>
      ) : <div className="rounded-xl border"><EmptyState icon={CalendarDays} title="Nothing planned" description="Requests you make show up here until they are over." /></div>}
      {cancel.isError && <p className="mt-2 text-sm text-destructive">{cancel.error.message}</p>}
    </section>
  )
}
