import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Mail,
  MapPin,
  Phone,
  Plus,
} from 'lucide-react'
import { CompanyDocs } from '#/components/company-docs'
import { DashboardPage } from '#/components/dashboard-page'
import { EmptyState } from '#/components/empty-state'
import { LeaveTable, RequestDialog, days } from '#/components/my-leave'
import { MonthPay, payFor } from '#/components/month-pay'
import { SalaryHistory } from '#/components/salary-history'
import type { SalaryEdit } from '#/components/salary-history'
import { CardsSkeleton } from '#/components/page-skeletons'
import {
  categoryOf,
  formatDay,
  holidayStyle,
} from '#/components/time-off-calendar'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from '#/components/ui/frame'
import { Input } from '#/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  MONTHLY_PAID_DAYS,
  WFH_WARNING_DAYS,
  daysInMonth,
  monthLabel,
  monthUsage,
  paidStatusLabel,
  shiftMonth,
} from '#/lib/leave-policy'
import type { RequestDetails } from '#/lib/leave-policy'
import { money } from '#/lib/pay'
import type { SalaryRecord } from '#/lib/pay'
import { cn } from '#/lib/utils'

export type Leave = {
  id: string
  start_date: string
  end_date: string
  duration_days: string
  reason: string | null
  status: string
  entry_type: string
  policy_name: string
  policy_category: string
  request_group_id: string | null
  details: RequestDetails | null
}
type Payment = {
  id: string
  amount: string
  currency: 'INR' | 'USD'
  status: string
  paid_on: string | null
  period_start: string | null
  period_end: string | null
  notes: string | null
  created_at: string
}
export type Me = {
  company: {
    name: string
    logo_url: string | null
    currency: 'INR' | 'USD'
    working_days: number[]
    role: string
  }
  person: null | {
    id: string
    first_name: string
    last_name: string | null
    work_email: string | null
    personal_email: string | null
    phone_number: string | null
    address: string | null
    avatar_url: string | null
    title: string
    department: string | null
    level: string | null
    start_date: string
  }
  holidays: { id: string; name: string; kind: string; date: string }[]
  docs: { id: string; title: string; kind: string; updated_at: string }[]
  leave: Leave[]
  payments: Payment[]
  salaries: SalaryRecord[]
  salaryEdits: SalaryEdit[]
  today: string
}

async function getMe() {
  const response = await fetch('/api/me')
  const payload = (await response.json()) as Me & { error?: string }
  if (!response.ok)
    throw new Error(payload.error ?? 'Could not load your space.')
  return payload
}

export const meQueryOptions = {
  queryKey: ['me'] as const,
  queryFn: getMe,
  staleTime: 60_000,
}

export const Route = createFileRoute('/dashboard/me')({
  validateSearch: (search): { month?: string } => ({
    month:
      typeof search.month === 'string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
        ? search.month
        : undefined,
  }),
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    void context.queryClient.prefetchQuery(meQueryOptions)
  },
  component: MyPage,
})

function MyPage() {
  const me = useQuery(meQueryOptions)
  return (
    <DashboardPage
      title="My space"
      description="Your details, time off, pay and company docs."
      skeleton="profile"
    >
      {me.isPending && <CardsSkeleton />}
      {me.isError && (
        <p className="text-sm text-destructive">{me.error.message}</p>
      )}
      {me.data && <MyContent data={me.data} />}
    </DashboardPage>
  )
}

function MyContent({ data }: { data: Me }) {
  const { person } = data
  const { month: chosen } = Route.useSearch()
  const navigate = Route.useNavigate()
  const [requesting, setRequesting] = useState(false)
  if (!person) {
    return (
      <EmptyState
        icon={FileText}
        title="Your record isn't linked yet"
        description="Ask HR to add you in People with this email address, or to send you an invitation. Company docs and holidays are below."
      />
    )
  }
  const name = `${person.first_name} ${person.last_name ?? ''}`.trim()
  const month = chosen ?? data.today.slice(0, 7)
  const showMonth = (next: string) =>
    void navigate({
      search: { month: next === data.today.slice(0, 7) ? undefined : next },
      replace: true,
      resetScroll: false,
    })
  return (
    <div className="flex flex-col gap-8">
      <Frame>
        <FramePanel className="flex flex-wrap items-center gap-4">
          <Avatar className="size-16">
            {person.avatar_url && (
              <AvatarImage src={person.avatar_url} alt="" />
            )}
            <AvatarFallback className="text-lg">
              {name
                .split(' ')
                .map((part) => part[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{name}</h2>
            <p className="text-sm text-muted-foreground">
              {person.title}
              {person.department ? ` · ${person.department}` : ''}
            </p>
            <p className="text-xs text-muted-foreground">
              Joined {formatDay(person.start_date, true)}
            </p>
          </div>
          <RequestAction data={data} onRequest={() => setRequesting(true)} />
        </FramePanel>
      </Frame>

      <MonthPicker month={month} today={data.today} onChange={showMonth} />
      <MonthSummary data={data} month={month} />

      <MonthPay data={data} month={month} />

      <MonthLeave data={data} month={month} />

      <div className="grid gap-5 sm:grid-cols-2">
        <MonthHolidays data={data} month={month} />
        <Frame>
          <FrameHeader>
            <FrameTitle>Contact details</FrameTitle>
            <FrameDescription>Ask HR to change these.</FrameDescription>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-2.5 text-sm">
            <Detail icon={Mail} value={person.work_email} label="Work email" />
            <Detail
              icon={Mail}
              value={person.personal_email}
              label="Personal email"
            />
            <Detail icon={Phone} value={person.phone_number} label="Phone" />
            <Detail icon={MapPin} value={person.address} label="Address" />
          </FramePanel>
        </Frame>
      </div>

      <SalaryHistory
        salaries={data.salaries}
        edits={data.salaryEdits}
        today={data.today}
      />

      <Frame>
        <FrameHeader>
          <FrameTitle>Complete leave history</FrameTitle>
          <FrameDescription>
            Every month. Also under Calendar in the sidebar.
          </FrameDescription>
        </FrameHeader>
        <LeaveTable
          leave={data.leave}
          emptyTitle="No leave yet"
          emptyDescription="Your requests and the leave HR records for you show up here."
        />
      </Frame>

      <MyDocs data={data} />
      {requesting && (
        <RequestDialog data={data} onClose={() => setRequesting(false)} />
      )}
    </div>
  )
}

function usageFor(data: Me, month: string) {
  return monthUsage(
    data.leave,
    month,
    data.company.working_days,
    new Set(data.holidays.map((holiday) => holiday.date)),
  )
}

/** The main thing to do here, with this month's paid day stated under it. */
function RequestAction({
  data,
  onRequest,
}: {
  data: Me
  onRequest: () => void
}) {
  const usage = usageFor(data, data.today.slice(0, 7))
  return (
    <div className="ml-auto flex flex-col items-end gap-1 text-right">
      <Button size="sm" onClick={onRequest}>
        <Plus data-icon="inline-start" />
        Request leave
      </Button>
      <p className="text-xs text-muted-foreground">
        {usage.paidLeft > 0
          ? `${usage.paidLeft} paid day available`
          : paidStatusLabel(usage)}
      </p>
    </div>
  )
}

const segment =
  'rounded-md px-3 text-muted-foreground data-pressed:bg-primary data-pressed:text-primary-foreground'

function MonthPicker({
  month,
  today,
  onChange,
}: {
  month: string
  today: string
  onChange: (month: string) => void
}) {
  const current = today.slice(0, 7)
  const previous = shiftMonth(current, -1)
  return (
    <section className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-base font-semibold">{monthLabel(month)}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          className="rounded-lg border bg-muted/40 p-0.5"
          size="sm"
          aria-label="Quick month"
          value={
            month === current
              ? ['current']
              : month === previous
                ? ['previous']
                : []
          }
          onValueChange={(value) => {
            if (value[0]) onChange(value[0] === 'previous' ? previous : current)
          }}
        >
          <ToggleGroupItem className={segment} value="current">
            This month
          </ToggleGroupItem>
          <ToggleGroupItem className={segment} value="previous">
            Previous month
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Month before"
            onClick={() => onChange(shiftMonth(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <Input
            type="month"
            aria-label="Show month"
            className="w-40"
            value={month}
            onChange={(event) => {
              if (event.target.value) onChange(event.target.value)
            }}
          />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Month after"
            onClick={() => onChange(shiftMonth(month, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </section>
  )
}

function Stat({
  label,
  value,
  note,
  tone,
}: {
  label: string
  value: string
  note: string
  tone?: 'warn' | 'bad'
}) {
  return (
    <div
      className={cn(
        'rounded-lg bg-muted/50 p-4',
        tone === 'warn' && 'ring-1 ring-amber-500/40',
        tone === 'bad' && 'ring-1 ring-destructive/40',
      )}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1 text-2xl font-semibold tabular-nums',
          tone === 'bad' && 'text-destructive',
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </div>
  )
}

function MonthSummary({ data, month }: { data: Me; month: string }) {
  const usage = usageFor(data, month)
  const pay = payFor(data, month)
  const waivedAll =
    pay.lines.length > 0 && pay.lines.every((line) => line.waived)
  const deducted = waivedAll
    ? 'Not deducted.'
    : pay.salary && pay.deducted
      ? `${money(pay.deducted, pay.salary.currency)} deducted from salary.`
      : 'Deducted from salary.'
  const past = month < data.today.slice(0, 7)
  const wfh = usage.wfh + usage.wfhPending
  const paidValue = usage.paidUsed
    ? `${usage.paidUsed} done`
    : usage.paidPending
      ? `${usage.paidPending} pending`
      : !usage.paidLeft
        ? 'None left'
        : past
          ? 'Not used'
          : `${usage.paidLeft} available`
  return (
    <Frame className="-mt-5">
      <FrameHeader>
        <FrameTitle>Leave summary</FrameTitle>
        <FrameDescription>{monthLabel(month)}</FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Paid leave"
            value={paidValue}
            note={
              !usage.paidLeft && !usage.paidUsed && !usage.paidPending
                ? 'Leave was already taken this month as unpaid.'
                : `${MONTHLY_PAID_DAYS} paid day a month. It does not carry over.`
            }
          />
          <Stat
            label="Unpaid leave"
            value={days(usage.unpaid)}
            tone={usage.unpaid ? 'bad' : undefined}
            note={`${usage.unpaid ? deducted : 'Nothing deducted.'}${usage.unpaidPending ? ` ${days(usage.unpaidPending)} more awaiting approval.` : ''}`}
          />
          <Stat
            label="Work from home"
            value={days(usage.wfh)}
            tone={wfh > WFH_WARNING_DAYS ? 'warn' : undefined}
            note={
              usage.wfhPending
                ? `${days(usage.wfhPending)} awaiting approval.`
                : 'Approved days.'
            }
          />
        </div>
        {wfh > WFH_WARNING_DAYS && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" />
            You are taking a lot of work from home: {days(wfh)} in{' '}
            {monthLabel(month)}, including requests still waiting.
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

const filters = [
  ['all', 'All'],
  ['paid', 'Paid'],
  ['unpaid', 'Unpaid'],
  ['wfh', 'WFH'],
] as const

function MonthLeave({ data, month }: { data: Me; month: string }) {
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all')
  const holidays = new Set(data.holidays.map((holiday) => holiday.date))
  const shown = data.leave.filter(
    (item) =>
      daysInMonth(item, month, data.company.working_days, holidays) > 0 &&
      (filter === 'all' || categoryOf(item.policy_category) === filter),
  )
  return (
    <Frame className="min-w-0">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <FrameTitle>Leave this month</FrameTitle>
        <ToggleGroup
          variant="outline"
          size="sm"
          aria-label="Filter by type"
          value={[filter]}
          onValueChange={(value) => {
            const next = filters.find(([key]) => key === value[0])
            if (next) setFilter(next[0])
          }}
        >
          {filters.map(([key, label]) => (
            <ToggleGroupItem key={key} value={key}>
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </FrameHeader>
      <LeaveTable
        leave={shown}
        emptyTitle="Nothing in this month"
        emptyDescription={`No ${filter === 'all' ? 'leave or work from home' : 'matching entries'} in ${monthLabel(month)}.`}
      />
    </Frame>
  )
}

function Detail({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof Mail
  value: string | null
  label: string
}) {
  return (
    <p className="flex items-start gap-2.5">
      <Icon
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        aria-label={label}
      />
      <span
        className={cn('min-w-0 break-words', !value && 'text-muted-foreground')}
      >
        {value || `No ${label.toLowerCase()}`}
      </span>
    </p>
  )
}

function MonthHolidays({ data, month }: { data: Me; month: string }) {
  const shown = data.holidays.filter((holiday) =>
    holiday.date.startsWith(month),
  )
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Holidays</FrameTitle>
        <FrameDescription>{monthLabel(month)}</FrameDescription>
      </FrameHeader>
      <FramePanel>
        {shown.length ? (
          shown.map((holiday) => (
            <div
              key={holiday.id}
              className="flex items-center gap-2 py-1.5 text-sm"
            >
              <span
                className={cn(
                  'w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-medium tabular-nums',
                  holidayStyle.chip,
                )}
              >
                {formatDay(holiday.date)}
              </span>
              <span className="min-w-0 flex-1 truncate">{holiday.name}</span>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">
            No holidays this month.
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

function MyDocs({ data }: { data: Me }) {
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Company docs</FrameTitle>
        <FrameDescription>
          Policies and guides published by your company.
        </FrameDescription>
      </FrameHeader>
      <FramePanel>
        <CompanyDocs docs={data.docs} />
      </FramePanel>
    </Frame>
  )
}
