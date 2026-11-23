import { Link, Navigate, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  CircleAlertIcon,
  CircleDollarSign,
  FileText,
  Users,
} from 'lucide-react'
import { DashboardPage } from '#/components/dashboard-page'
import { CardsSkeleton } from '#/components/page-skeletons'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import { Card, CardHeader, CardPanel } from '#/components/ui/card'
import { formatRange } from '#/components/time-off-calendar'
import { useWorkspace, workspaceQueryOptions } from '#/lib/workspace-client'
import { timeOffQueryOptions } from '#/routes/dashboard/time-off'
import {
  Frame,
  FrameDescription,
  FrameFooter,
  FrameHeader,
  FrameTitle,
} from '@/components/ui/frame'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
  // type ChartConfig,
} from '#/components/ui/chart'
import { useMemo } from 'react'
import { Pie, PieChart } from 'recharts'
import { Label } from '#/components/ui/label'

type Overview = {
  peopleCount: number
  pendingLeaveCount: number
  paymentsThisMonthCount: number
  recentPeople: {
    id: string
    first_name: string
    last_name: string | null
    title: string
  }[]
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

export const description = 'A donut chart with text'
const chartData = [
  { browser: 'chrome', visitors: 275, fill: 'var(--color-chrome)' },
  { browser: 'safari', visitors: 200, fill: 'var(--color-safari)' },
  { browser: 'firefox', visitors: 287, fill: 'var(--color-firefox)' },
  { browser: 'edge', visitors: 173, fill: 'var(--color-edge)' },
  { browser: 'other', visitors: 190, fill: 'var(--color-other)' },
]
const chartConfig = {
  visitors: {
    label: 'Visitors',
  },
  chrome: {
    label: 'Chrome',
    color: 'var(--chart-1)',
  },
  safari: {
    label: 'Safari',
    color: 'var(--chart-2)',
  },
  firefox: {
    label: 'Firefox',
    color: 'var(--chart-3)',
  },
  edge: {
    label: 'Edge',
    color: 'var(--chart-4)',
  },
  other: {
    label: 'Other',
    color: 'var(--chart-5)',
  },
} satisfies ChartConfig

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
  const totalVisitors = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.visitors, 0)
  }, [])

  return (
    <DashboardPage title="Overview" wide showHeading={false}>
      <div className="mx-auto grid max-w-6xl gap-8 pb-8 pt-2 sm:pt-4">
        <header className="grid gap-2">
          <h1 className="text-base font-medium leading-none tracking-[-0.045em] ">
            Overview
          </h1>
          {/* <p className="text-sm text-muted-foreground">
            {workspace?.company_name}
          </p> */}
        </header>
        {can?.calendar.read && (
          <Frame className="w-full max-w-3xl">
            <FrameHeader className="flex gap-2 flex-row items-center text-muted-foreground! p-0 px-2 py-2 text-xs!">
              <div>
                <CalendarCheck
                  className="size-3.5 "
                  strokeWidth={1}
                  aria-hidden="true"
                />
              </div>
              <FrameTitle className="uppercase font-normal text-xs!">
                Leave to review
              </FrameTitle>
              <FrameDescription
                className="text-sm leading-5 text-muted-foreground"
                aria-live="polite"
              >
                {pendingCount > 0
                  ? `${pendingCount} ${pendingCount === 1 ? 'request needs' : 'requests need'} a decision`
                  : leave.isPending
                    ? 'Checking for new requests…'
                    : leave.isError
                      ? 'Could not load leave requests.'
                      : 'No requests are waiting for a decision.'}
              </FrameDescription>
              <Button
                className="h-12 w-full rounded-xl px-4 motion-safe:transition-[scale,background-color] motion-safe:duration-150 motion-safe:active:scale-[0.97] sm:h-12 sm:w-auto"
                variant={pendingCount > 0 ? 'default' : 'outline'}
                render={
                  pendingCount > 0 ? (
                    <Link
                      to="/dashboard/time-off/leaves"
                      search={{ view: 'pending' }}
                    />
                  ) : (
                    <Link to="/dashboard/time-off" />
                  )
                }
              >
                {pendingCount > 0 ? 'Review requests' : 'Open calendar'}
                <ArrowRight aria-hidden="true" />
              </Button>
            </FrameHeader>
            <Card>
              hi
              {pending && pending.length > 0 && (
                <CardPanel className="px-4 pb-4 sm:px-4">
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

        {overview.isPending && <CardsSkeleton />}
        {overview.isError && (
          <p role="alert" className="text-sm text-destructive">
            {overview.error.message}
          </p>
        )}
        {data && (can?.people.read || can?.payroll.read || can?.docs.read) && (
          <div
            className={
              can.people.read
                ? 'grid items-start gap-4 lg:grid-cols-3 -lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]'
                : 'grid gap-4'
            }
          >
            {can.people.read && (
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
                {/* <FrameFooter>
            <div className="flex gap-1 text-muted-foreground text-xs">
              <CircleAlertIcon className="size-3 h-lh shrink-0" />
              <p>This will take a few seconds to complete.</p>
            </div>
          </FrameFooter> */}
              </Frame>
            )}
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
                  Company snapshot
                </FrameTitle>
                {/* <FrameDescription>
             No requests are waiting for a decision.
            </FrameDescription> */}
              </FrameHeader>
              <Card>
                <CardPanel>
                  <div className="divide-y divide-border">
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
                        to="/dashboard/payroll"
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
                  Expenses
                </FrameTitle>
                {/* <FrameDescription>
             No requests are waiting for a decision.
            </FrameDescription> */}
              </FrameHeader>
              <Card>
                <CardPanel>
                  <ChartContainer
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
                  </ChartContainer>
                </CardPanel>
              </Card>
              {/* <FrameFooter>
            <div className="flex gap-1 text-muted-foreground text-xs">
              <CircleAlertIcon className="size-3 h-lh shrink-0" />
              <p>This will take a few seconds to complete.</p>
            </div>
          </FrameFooter> */}
            </Frame>
          </div>
        )}
      </div>
    </DashboardPage>
  )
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
  to: '/dashboard/people' | '/dashboard/payroll' | '/dashboard/docs'
  icon: typeof Users
  label: string
  value?: number
}) {
  return (
    <Link
      to={to}
      className="group flex min-h-16 items-center gap-4 rounded-lg px-2 py-2 text-sm outline-none motion-safe:transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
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
