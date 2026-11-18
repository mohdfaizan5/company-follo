import { Link, Navigate, createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  CalendarCheck,
  ChevronRight,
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

  return (
    <DashboardPage title="Overview" wide showHeading={false}>
      <div className="mx-auto grid max-w-6xl gap-8 pb-8 pt-2 sm:pt-4">
        <header className="grid gap-2">
          <h1 className="text-[2rem] font-semibold leading-none tracking-[-0.045em] sm:text-4xl">
            Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            {workspace?.company_name}
          </p>
        </header>

        {can?.calendar.read && (
          <Card className="overflow-hidden bg-[#14151c]">
            <CardHeader className="p-4 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="flex min-w-0 items-start gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-white/8 bg-white/5 text-foreground">
                    <CalendarCheck
                      className="size-5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </span>
                  <div className="grid min-w-0 gap-2">
                    <h2 className="text-xl font-semibold tracking-tight">
                      Leave to review
                    </h2>
                    <p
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
                    </p>
                  </div>
                </div>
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
              </div>
            </CardHeader>
            {pending && pending.length > 0 && (
              <CardPanel className="px-4 pb-4 sm:px-8 sm:pb-8">
                <ul className="divide-y divide-border rounded-xl border border-border bg-background/25 px-4">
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
                            {formatRange(request.start_date, request.end_date)}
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
                ? 'grid items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]'
                : 'grid gap-8'
            }
          >
            {can.people.read && (
              <Card>
                <CardHeader className="px-4 sm:px-6">
                  <h2 className="text-base font-semibold tracking-tight">
                    Recently added
                  </h2>
                </CardHeader>
                <CardPanel className="px-4 pb-4 sm:px-6 sm:pb-6">
                  {data.recentPeople.length ? (
                    <ul className="divide-y divide-border">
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
                              <span className="block break-words text-sm font-medium">
                                {person.first_name} {person.last_name}
                              </span>
                              {person.title && (
                                <span className="block break-words text-xs leading-5 text-muted-foreground">
                                  {person.title}
                                </span>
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
            )}
            <Card>
              <CardHeader className="px-4 sm:px-6">
                <h2 className="text-base font-semibold tracking-tight">
                  Company snapshot
                </h2>
              </CardHeader>
              <CardPanel className="px-4 pb-4 sm:px-6 sm:pb-6">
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
