import { Link, Navigate, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  CalendarCheck,
  ChevronRight,
  CircleAlertIcon,
  CircleDollarSign,
  FileText,
  Plus,
  Users,
} from 'lucide-react'
import { DashboardPage } from '#/components/dashboard-page'
import { CardsSkeleton } from '#/components/page-skeletons'
import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '#/components/ui/avatar'
import { Card, CardPanel } from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import { formatRange } from '#/components/time-off-calendar'
import { useWorkspace, workspaceQueryOptions } from '#/lib/workspace-client'
import { timeOffQueryOptions } from '#/routes/dashboard/calendar'
import { Frame, FrameHeader, FrameTitle } from '@/components/ui/frame'
import { ExpensesPieChart } from '#/components/charts/expenses-pie-chart'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

type Overview = {
  peopleCount: number
  pendingLeaveCount: number
  paymentsThisMonthCount: number
  workforce: {
    atWork: WorkforcePerson[]
    away: WorkforcePerson[]
    remote: WorkforcePerson[]
  }
  holidays: {
    id: string
    name: string
    kind: string
    date: string
  }[]
  expenseBreakdown: {
    label: string
    amount: string
    currency: 'INR' | 'USD'
  }[]
}

type WorkforcePerson = {
  id: string
  first_name: string
  last_name: string | null
  avatar_url: string | null
  title: string
}

export async function getOverview() {
  const response = await fetch('/api/overview')
  const payload = (await response.json()) as Overview & { error?: string }
  if (!response.ok)
    throw new Error(payload.error ?? 'Could not load your overview.')
  return payload
}

export const overviewQueryOptions = {
  queryKey: ['overview'] as const,
  queryFn: getOverview,
  staleTime: 60_000,
}

export const Route = createFileRoute('/dashboard/')({
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    await Promise.all([
      context.queryClient.ensureQueryData(workspaceQueryOptions),
      context.queryClient.ensureQueryData(overviewQueryOptions),
    ])
  },
  component: Dashboard,
})

function Dashboard() {
  const overview = useQuery(overviewQueryOptions)
  const { data: workspace } = useWorkspace(true)
  const can = workspace?.permissions
  const leave = useQuery({
    ...timeOffQueryOptions,
    enabled: Boolean(can?.calendar.read),
  })

  if (workspace?.role === 'employee')
    return <Navigate to="/dashboard/me" replace />

  const pending = leave.data?.requests
    .filter((request) => request.status === 'pending')
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const pendingCount = pending?.length ?? overview.data?.pendingLeaveCount ?? 0
  const data = overview.data
  const expenseCurrency = workspace?.default_currency === 'USD' ? 'USD' : 'INR'

  return (
    <DashboardPage title="Overview" wide showHeading={false}>
      <div className="mx-auto grid max-w-5xl gap-8 pb-8 pt-2 sm:pt-4">
        <header className="grid gap-2">
          <h1 className="text-base font-medium leading-none tracking-[-0.045em] ">
            Overview
          </h1>
          {/* <p className="text-sm text-muted-foreground">
            {workspace?.company_name}
          </p> */}
        </header>
        <section className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-12">
          {can?.calendar.read && (
            <Frame className="w-full md:col-span-2 xl:col-span-9 xl:col-start-1 xl:row-start-1">
              <FrameHeader className="flex justify-between   gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
                <div className="flex items-center gap-2">
                  <CalendarCheck
                    className="size-3.5 "
                    strokeWidth={1}
                    aria-hidden="true"
                  />
                  <FrameTitle className="uppercase font-normal text-xs!">
                    <Link
                      to="/dashboard/calendar/leaves"
                      search={{ view: 'pending' }}
                      className="group inline-flex items-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Leave to review
                      <ArrowUpRight
                        aria-hidden="true"
                        className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                      />
                    </Link>
                  </FrameTitle>
                </div>
                {/* <FrameDescription
                className="text-sm leading-5 text-muted-foreground"
                aria-live="polite"
              ></FrameDescription> */}
              </FrameHeader>
              <Card className="px-4 pt-2 pb-4 sm:px-4">
                <p className=" text-sm text-muted-foreground">
                  {pendingCount > 0
                    ? `${pendingCount} ${pendingCount === 1 ? 'request needs' : 'requests need'} a decision`
                    : leave.isPending
                      ? 'Checking for new requests…'
                      : leave.isError
                        ? 'Could not load leave requests.'
                        : 'No requests are waiting for a decision.'}
                </p>
                {pending && pending.length > 0 && (
                  <CardPanel className="">
                    <ul className="divide-y divide-border rounded-xl  border-border bg-background/25 px-4">
                      {pending.slice(0, 3).map((request) => {
                        const days = Number(request.duration_days)
                        return (
                          <li
                            key={request.id}
                            className="flex items-center gap-4 py-4"
                          >
                            <PersonAvatar
                              first={request.first_name}
                              last={request.last_name}
                              image={request.avatar_url}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="break-words text-sm font-medium">
                                {request.first_name} {request.last_name}
                              </p>
                              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                {request.policy_name} ·{' '}
                                {formatRange(
                                  request.start_date,
                                  request.end_date,
                                )}
                              </p>
                            </div>
                            <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {days} {days === 1 ? 'day' : 'days'}
                            </p>
                          </li>
                        )
                      })}
                    </ul>
                    {pending.length > 3 && (
                      <p className="mt-4 text-xs text-muted-foreground">
                        +{pending.length - 3} more in the review queue
                      </p>
                    )}
                  </CardPanel>
                )}
              </Card>
            </Frame>
          )}
          <Frame className="w-full xl:col-span-5 xl:col-start-1 xl:row-start-2">
            <FrameHeader className="flex gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
              <div>
                <CalendarCheck
                  className="size-3.5 "
                  strokeWidth={1}
                  aria-hidden="true"
                />
              </div>
              <FrameTitle className="uppercase font-normal text-xs!">
                <Link
                  to="/dashboard/people"
                  className="group inline-flex items-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Workforce overview
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  />
                </Link>
              </FrameTitle>
              {/* <FrameDescription></FrameDescription> */}
            </FrameHeader>
            <Card>
              <CardPanel className="flex flex-wrap gap-8 md:justify-between px-4 pb-4 sm:px-4">
                <Link
                  to="/dashboard/people"
                  search={{ status: 'at_work' }}
                  className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="text-sm text-muted-foreground">
                    At work{' '}
                    <span className="text-muted-foreground">
                      ({data?.workforce.atWork.length ?? 0})
                    </span>
                  </p>
                  <AvatarGroup topmost="last">
                    {data?.workforce.atWork.slice(0, 3).map((person) => (
                      <PersonAvatar
                        key={person.id}
                        first={person.first_name}
                        last={person.last_name}
                        image={person.avatar_url}
                      />
                    ))}
                    {(data?.workforce.atWork.length ?? 0) > 3 && (
                      <AvatarGroupCount>
                        +{data!.workforce.atWork.length - 3}
                      </AvatarGroupCount>
                    )}
                  </AvatarGroup>
                </Link>
                <Link
                  to="/dashboard/people"
                  search={{ status: 'away' }}
                  className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <p className="text-sm text-muted-foreground">
                    On leave{' '}
                    <span className="text-muted-foreground">
                      ({data?.workforce.away.length ?? 0})
                    </span>
                  </p>
                  <AvatarGroup topmost="last">
                    {data?.workforce.away.slice(0, 3).map((person) => (
                      <PersonAvatar
                        key={person.id}
                        first={person.first_name}
                        last={person.last_name}
                        image={person.avatar_url}
                      />
                    ))}
                    {(data?.workforce.away.length ?? 0) > 3 && (
                      <AvatarGroupCount>
                        +{data!.workforce.away.length - 3}
                      </AvatarGroupCount>
                    )}
                  </AvatarGroup>
                </Link>
              </CardPanel>
            </Card>
          </Frame>

          <Frame className="w-full xl:col-span-9 xl:col-start-1 xl:row-start-3">
            <FrameHeader className="flex gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
              <div>
                <CalendarCheck
                  className="size-3.5 "
                  strokeWidth={1}
                  aria-hidden="true"
                />
              </div>
              <FrameTitle className="uppercase font-normal text-xs!">
                <Link
                  to="/dashboard/calendar"
                  className="group inline-flex items-center gap-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Events and holidays
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  />
                </Link>
              </FrameTitle>
              {/* <FrameDescription></FrameDescription> */}
            </FrameHeader>
            <Card>
              <Table>
                <TableCaption className="sr-only">
                  Upcoming company holidays
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Holiday</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.holidays.length ? (
                    data.holidays.map((holiday) => (
                      <TableRow key={holiday.id}>
                        <TableCell className="font-medium">
                          {holiday.name}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {formatHolidayDate(holiday.date)}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={2}
                        className="py-6 text-center text-muted-foreground"
                      >
                        {overview.isPending
                          ? 'Loading upcoming holidays…'
                          : 'No upcoming holidays.'}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <CardPanel className="px-4 pb-4 sm:px-4"></CardPanel>
            </Card>
          </Frame>

          {overview.isPending && (
            <div className="md:col-span-2 xl:col-span-12">
              <CardsSkeleton />
            </div>
          )}
          {overview.isError && (
            <p
              role="alert"
              className="text-sm text-destructive md:col-span-2 xl:col-span-12"
            >
              {overview.error.message}
            </p>
          )}
          {data &&
            (can?.people.read ||
              can?.payroll.read ||
              can?.docs.read ||
              can?.expenses.read) && (
              <div className="contents">
                {/* {can.people.read && (
              <Frame className="w-full max-w-xl">
                <FrameHeader className="flex gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
                  <div>
                    <CalendarCheck
                      className="size-3.5 "
                      strokeWidth={1}
                      aria-hidden="true"
                    />
                  </div>
                  <FrameTitle className="uppercase font-normal text-xs!">
                    Recently added
                  </FrameTitle>
                </FrameHeader>
                <Card>
                  <CardPanel className="p-4">
                    {data.recentPeople.length ? (
                      <ul className="">
                        {data.recentPeople.map((person) => (
                          <li key={person.id}>
                            <Link
                              to="/dashboard/people/$personId"
                              params={{ personId: person.id }}
                              className="group flex min-h-16 items-center gap-4 rounded-lg py-2 outline-none motion-safe:transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <PersonAvatar
                                first={person.first_name}
                                last={person.last_name}
                              />
                              <span className="min-w-0 flex-1">
                                <p className="block break-words text-xs! font-medium">
                                  {person.first_name} {person.last_name}
                                </p>
                                {person.title && (
                                  <p className="block break-words text-xs! leading-5 text-muted-foreground">
                                    {person.title}
                                  </p>
                                )}
                              </span>
                              <ChevronRight
                                className="mr-2 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                                aria-hidden="true"
                                strokeWidth={1.75}
                              />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-2 text-sm text-muted-foreground">
                        New team members will appear here.
                      </p>
                    )}
                  </CardPanel>
                </Card>
                <FrameFooter>
            <div className="flex gap-1 text-muted-foreground text-xs">
              <CircleAlertIcon className="size-3 h-lh shrink-0" />
              <p>This will take a few seconds to complete.</p>
            </div>
          </FrameFooter>
              </Frame>
            )} */}
                {(can.people.read || can.payroll.read || can.docs.read) && (
                  <Frame className="w-full xl:col-span-4 xl:col-start-6 xl:row-start-2">
                    <FrameHeader className="flex flex-row items-center gap-2 p-0 px-2 py-2 text-xs text-muted-foreground!">
                      <div>
                        <CalendarCheck
                          className="size-3.5 "
                          strokeWidth={1}
                          aria-hidden="true"
                        />
                      </div>
                      <FrameTitle className="uppercase font-normal text-xs!">
                        Company snapshot
                      </FrameTitle>
                    </FrameHeader>
                    <Card>
                      <CardPanel className="p-0">
                        <div className="space-y-2 px-2 py-2">
                          {can.people.read && (
                            <SnapshotLink
                              to="/dashboard/people"
                              icon={Users}
                              label="Active team members"
                              value={data.peopleCount}
                            />
                          )}
                          {can.payroll.read && (
                            <SnapshotLink
                              to="/dashboard/finance"
                              icon={CircleDollarSign}
                              label="Payments logged this month"
                              value={data.paymentsThisMonthCount}
                            />
                          )}
                          {can.docs.read && (
                            <SnapshotLink
                              to="/dashboard/docs"
                              icon={FileText}
                              label="Company documents"
                            />
                          )}
                        </div>
                      </CardPanel>
                    </Card>
                    {/* <FrameFooter>
            <div className="flex gap-1 text-muted-foreground text-xs">
              <CircleAlertIcon className="size-3 h-lh shrink-0" />
              <p>This will take a few seconds to complete.</p>
            </div>
          </FrameFooter> */}
                  </Frame>
                )}

                {can.expenses.read && (
                  <Frame className="w-full xl:col-span-3 xl:col-start-10 xl:row-span-3 xl:row-start-1">
                    <FrameHeader className="flex gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
                      <div>
                        <CalendarCheck
                          className="size-3.5 "
                          strokeWidth={1}
                          aria-hidden="true"
                        />
                      </div>
                      <FrameTitle className="uppercase font-normal text-xs!">
                        <Link
                          to="/dashboard/finance"
                          search={{ view: 'expenses' }}
                          className="hover:text-foreground"
                        >
                          Expenses
                        </Link>
                      </FrameTitle>
                      {can.expenses.write && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="ml-auto border-0"
                          aria-label="Add expense"
                          render={
                            <Link
                              to="/dashboard/finance"
                              search={{ view: 'expenses', add: 'expense' }}
                            />
                          }
                        >
                          <Plus />
                        </Button>
                      )}
                    </FrameHeader>
                    <Card>
                      <CardPanel>
                        <ExpensesPieChart
                          expenses={data.expenseBreakdown}
                          currency={expenseCurrency}
                        />
                        {/* <ChartContainer
                    config={chartConfig}
                    className="mx-auto aspect-square max-h-[250px]"
                  >
                    <PieChart>
                      <ChartTooltip
                        cursor={false}
                        content={<ChartTooltipContent hideLabel />}
                      />
                      <Pie
                        data={chartData}
                        dataKey="visitors"
                        nameKey="browser"
                        innerRadius={60}
                        strokeWidth={5}
                      >
                        <Label
                          content={({ viewBox }) => {
                            if (viewBox && 'cx' in viewBox && 'cy' in viewBox) {
                              return (
                                <text
                                  x={viewBox.cx}
                                  y={viewBox.cy}
                                  textAnchor="middle"
                                  dominantBaseline="middle"
                                >
                                  <tspan
                                    x={viewBox.cx}
                                    y={viewBox.cy}
                                    className="fill-foreground text-3xl font-bold"
                                  >
                                    {totalVisitors.toLocaleString()}
                                  </tspan>
                                  <tspan
                                    x={viewBox.cx}
                                    y={(viewBox.cy || 0) + 24}
                                    className="fill-muted-foreground"
                                  >
                                    Visitors
                                  </tspan>
                                </text>
                              )
                            }
                          }}
                        />
                      </Pie>
                    </PieChart>
                  </ChartContainer> */}
                      </CardPanel>
                    </Card>
                    {/* <FrameFooter>
            <div className="flex gap-1 text-muted-foreground text-xs">
              <CircleAlertIcon className="size-3 h-lh shrink-0" />
              <p>This will take a few seconds to complete.</p>
            </div>
          </FrameFooter> */}
                  </Frame>
                )}
              </div>
            )}
        </section>
      </div>
    </DashboardPage>
  )
}

function formatHolidayDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`))
}

function PersonAvatar({
  first,
  last,
  image,
}: {
  first: string
  last: string | null
  image?: string | null
}) {
  return (
    <Avatar className="size-8 shrink-0" aria-hidden="true">
      {image && <AvatarImage src={image} alt="" />}
      <AvatarFallback className="bg-muted text-xs font-medium text-muted-foreground">
        {`${first.charAt(0)}${last?.charAt(0) ?? ''}`.toUpperCase()}
      </AvatarFallback>
    </Avatar>
  )
}

function SnapshotLink({
  to,
  icon: Icon,
  label,
  value,
}: {
  to: '/dashboard/people' | '/dashboard/finance' | '/dashboard/docs'
  icon: typeof Users
  label: string
  value?: number
}) {
  return (
    <Link
      to={to}
      className="group flex  items-center gap-4 rounded-lg px-2 py-2 text-sm outline-none motion-safe:transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
        strokeWidth={1.75}
      />
      <span className="min-w-0 flex-1 font-medium">{label}</span>
      {value !== undefined && (
        <span className="font-semibold tabular-nums">
          {value.toLocaleString()}
        </span>
      )}
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
        aria-hidden="true"
        strokeWidth={1.75}
      />
    </Link>
  )
}
