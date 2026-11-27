import {
  Link,
  Outlet,
  createFileRoute,
  useChildMatches,
} from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  FileText,
  Inbox,
  Pencil,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { EmptyState } from '#/components/empty-state'
import { DashboardPage } from '#/components/dashboard-page'
import { CalendarSkeleton } from '#/components/page-skeletons'
import {
  TimeOffCalendar,
  categoryOf,
  categoryStyles,
  formatDay,
  formatRange,
  holidayStyle,
} from '#/components/time-off-calendar'
import type {
  CalendarHoliday,
  LeaveCategory,
} from '#/components/time-off-calendar'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Checkbox } from '#/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Input } from '#/components/ui/input'
import {
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerMenu,
  DrawerMenuItem,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from '#/components/ui/drawer'
import { Group, GroupSeparator } from '#/components/ui/group'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '#/components/ui/menu'
import { NativeSelect, NativeSelectOption } from '#/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Tabs, TabsList, TabsPanel, TabsTab } from '#/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { cn } from '#/lib/utils'
import { appToast } from '#/lib/toast'
import { useWorkspace } from '#/lib/workspace-client'
import { Textarea } from '#/components/ui/textarea'

type Policy = {
  id: string
  name: string
  category: string
  annual_allowance: string
  accrues: boolean
  carry_forward_limit: string
  allow_half_days: boolean
}
type Leave = {
  id: string
  employment_id: string
  leave_policy_id: string
  start_date: string
  end_date: string
  duration_days: string
  reason: string | null
  status: string
  entry_type: string
  first_name: string
  last_name: string | null
  avatar_url: string | null
  policy_name: string
  policy_category: string
  created_by_name: string | null
  created_by_role: string | null
}
type Person = {
  employment_id: string
  first_name: string
  last_name: string | null
  title: string
  avatar_url: string | null
}
type Data = {
  policies: Policy[]
  holidays: CalendarHoliday[]
  requests: Leave[]
  people: Person[]
  today: string
  workingDays: number[]
  balances: {
    employment_id: string
    policy_id: string
    earned: number
    carried: number
    used: number
    available: number
  }[]
}

async function getTimeOff() {
  const response = await fetch('/api/time-off')
  const data = (await response.json()) as Data & { error?: string }
  if (!response.ok) throw new Error(data.error ?? 'Could not load time off.')
  return data
}

export const timeOffQueryOptions = {
  queryKey: ['time-off'] as const,
  queryFn: getTimeOff,
  staleTime: 30_000,
}

export const Route = createFileRoute('/dashboard/calendar')({
  validateSearch: (search: Record<string, unknown>) => ({
    recordFor:
      typeof search.recordFor === 'string' &&
      /^[0-9a-f-]{36}$/i.test(search.recordFor)
        ? search.recordFor
        : undefined,
  }),
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    void context.queryClient.prefetchQuery(timeOffQueryOptions)
  },
  component: CalendarPage,
})

type DialogState =
  | {
      type: 'leave'
      mode: 'request' | 'recorded'
      employmentId?: string
    }
  | { type: 'editLeave'; leave: Leave }
  | { type: 'details'; leaveId: string; date?: string }
  | { type: 'holiday'; holiday?: CalendarHoliday }
  | { type: 'policy'; policy?: Policy }
  | null

function CalendarPage() {
  const childMatches = useChildMatches()
  return childMatches.length ? <Outlet /> : <TimeOffPage mode="calendar" />
}

export type LeaveView = 'upcoming' | 'past' | 'pending' | 'all'

export function TimeOffPage({
  mode = 'calendar',
  leaveView = 'upcoming',
  onLeaveViewChange,
}: {
  mode?: 'calendar' | 'leaves'
  leaveView?: LeaveView
  onLeaveViewChange?: (view: LeaveView) => void
}) {
  const { recordFor } = Route.useSearch()
  const query = useQuery(timeOffQueryOptions)
  const workspace = useWorkspace(true)
  const canWrite = workspace.data?.permissions.calendar.write ?? false
  const [dialog, setDialog] = useState<DialogState>(null)
  const openedRecordFor = useRef<string | null>(null)
  const [personFilter, setPersonFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | LeaveCategory>(
    'all',
  )
  const data = query.data
  const selectedLeave =
    dialog?.type === 'details'
      ? data?.requests.find((leave) => leave.id === dialog.leaveId)
      : undefined
  const isCalendar = mode === 'calendar'
  const title = isCalendar ? 'Time off' : 'Leave requests'
  const closeDialog = () => setDialog(null)
  const activeFilters =
    Number(Boolean(personFilter)) + Number(categoryFilter !== 'all')
  const filteredRequests = useMemo(
    () =>
      data?.requests.filter(
        (leave) =>
          (!personFilter || leave.employment_id === personFilter) &&
          (categoryFilter === 'all' ||
            categoryOf(leave.policy_category) === categoryFilter),
      ) ?? [],
    [data, personFilter, categoryFilter],
  )
  const pendingCount = data?.requests.filter(
    (leave) => leave.status === 'pending',
  ).length

  useEffect(() => {
    if (
      !recordFor ||
      !data ||
      !canWrite ||
      openedRecordFor.current === recordFor
    )
      return
    if (!data.people.some((person) => person.employment_id === recordFor))
      return
    openedRecordFor.current = recordFor
    setDialog({ type: 'leave', mode: 'recorded', employmentId: recordFor })
  }, [canWrite, data, recordFor])

  return (
    <DashboardPage title={title} skeleton="calendar" wide showHeading={false}>
      <div className="mx-auto grid max-w-6xl gap-4 pb-8">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0 grid gap-2">
            <h1 className="text-base font-semibold leading-none tracking-[-0.045em] ">
              {title}
            </h1>
            {/* <p className="text-sm text-muted-foreground">
              {isCalendar
                ? 'Team leave, remote work and holidays'
                : 'Review requests and manage leave records'}
            </p> */}
          </div>
          <div className="hidden w-full flex-wrap items-center gap-2 sm:flex sm:w-auto">
            {/* <Button
              variant="outline"
              className=""
              render={
                isCalendar ? (
                  <Link
                    to="/dashboard/calendar/leaves"
                    search={pendingCount ? { view: 'pending' } : {}}
                  />
                ) : (
                  <Link to="/dashboard/calendar" />
                )
              }
            >
              {isCalendar ? 'Leave requests --' : 'Calendar'}
              {isCalendar && Boolean(pendingCount) && (
                <span className="rounded-full bg-muted px-2 text-xs tabular-nums text-foreground">
                  {pendingCount}
                </span>
              )}
            </Button> */}
            {data &&
              canWrite &&
              (isCalendar ? (
                <Group aria-label="Calendar actions">
                  <Button
                    onClick={() =>
                      setDialog({ type: 'leave', mode: 'request' })
                    }
                  >
                    <CalendarPlus strokeWidth={1.75} />
                    Leave request
                  </Button>
                  <GroupSeparator className="bg-primary/72" />
                  <Menu>
                    <MenuTrigger
                      render={
                        <Button
                          aria-label="More calendar actions"
                          size="icon"
                        />
                      }
                    >
                      <ChevronDown aria-hidden="true" className="size-4" />
                    </MenuTrigger>
                    <MenuPopup align="end">
                      <MenuItem onClick={() => setDialog({ type: 'holiday' })}>
                        <CalendarDays />
                        Add holiday
                      </MenuItem>
                    </MenuPopup>
                  </Menu>
                </Group>
              ) : (
                <Button
                  onClick={() => setDialog({ type: 'leave', mode: 'recorded' })}
                >
                  <CalendarPlus strokeWidth={1.75} />
                  Record leave
                </Button>
              ))}
          </div>
          <div className="flex shrink-0 justify-end sm:hidden">
            {data && canWrite ? (
              <Group aria-label="Time off actions">
                <Button
                  onClick={() =>
                    setDialog(
                      isCalendar
                        ? { type: 'leave', mode: 'request' }
                        : { type: 'leave', mode: 'recorded' },
                    )
                  }
                >
                  <CalendarPlus strokeWidth={1.75} />
                  {isCalendar ? 'Leave request' : 'Record leave'}
                </Button>
                <GroupSeparator className="bg-primary/72" />
                <Drawer>
                  <DrawerTrigger
                    render={
                      <Button aria-label="More time off actions" size="icon" />
                    }
                  >
                    <ChevronDown aria-hidden="true" className="size-4" />
                  </DrawerTrigger>
                  <DrawerPopup showBar>
                    <DrawerHeader className="text-center">
                      <DrawerTitle>Time off</DrawerTitle>
                      <DrawerDescription>
                        More calendar actions
                      </DrawerDescription>
                    </DrawerHeader>
                    <DrawerPanel scrollable={false}>
                      <DrawerMenu>
                        {isCalendar && (
                          <DrawerMenuItem
                            onClick={() => setDialog({ type: 'holiday' })}
                          >
                            <CalendarDays aria-hidden="true" />
                            Add holiday
                          </DrawerMenuItem>
                        )}
                        <DrawerMenuItem
                          render={
                            isCalendar ? (
                              <Link
                                to="/dashboard/calendar/leaves"
                                search={pendingCount ? { view: 'pending' } : {}}
                              />
                            ) : (
                              <Link to="/dashboard/calendar" />
                            )
                          }
                        >
                          <CalendarDays aria-hidden="true" />
                          {isCalendar ? 'Leave requests' : 'Calendar'}
                          {isCalendar && Boolean(pendingCount) && (
                            <span className="ms-auto tabular-nums text-muted-foreground">
                              {pendingCount}
                            </span>
                          )}
                        </DrawerMenuItem>
                      </DrawerMenu>
                    </DrawerPanel>
                    <DrawerFooter
                      className="justify-center sm:justify-center"
                      variant="bare"
                    >
                      <DrawerClose render={<Button variant="outline" />}>
                        Close
                      </DrawerClose>
                    </DrawerFooter>
                  </DrawerPopup>
                </Drawer>
              </Group>
            ) : (
              <Button
                variant="outline"
                render={
                  isCalendar ? (
                    <Link
                      to="/dashboard/calendar/leaves"
                      search={pendingCount ? { view: 'pending' } : {}}
                    />
                  ) : (
                    <Link to="/dashboard/calendar" />
                  )
                }
              >
                {isCalendar ? 'Leave requests' : 'Calendar'}
              </Button>
            )}
          </div>
        </header>
        {query.isPending && <CalendarSkeleton />}
        {query.isError && (
          <p role="alert" className="text-sm text-destructive">
            {query.error.message}
          </p>
        )}
        {data && isCalendar && (
          <TimeOffCalendar
            holidays={data.holidays}
            requests={filteredRequests}
            today={data.today}
            workingDays={data.workingDays}
            showAgenda
            onHolidayClick={
              canWrite
                ? (holiday) => setDialog({ type: 'holiday', holiday })
                : undefined
            }
            onLeaveClick={(leave, date) =>
              setDialog({ type: 'details', leaveId: leave.id, date })
            }
            filters={
              <Popover>
                <PopoverTrigger
                  render={<Button variant="outline" size="sm" />}
                  className="rounded-xl px-2 text-xs motion-safe:transition-[scale,background-color] motion-safe:duration-150 motion-safe:active:scale-[0.97] sm:px-4 sm:text-sm"
                >
                  <SlidersHorizontal strokeWidth={1.75} />
                  Filters
                  {activeFilters > 0 && (
                    <span className="rounded-full bg-secondary px-2 text-xs tabular-nums">
                      {activeFilters}
                    </span>
                  )}
                </PopoverTrigger>
                <PopoverPopup
                  align="end"
                  sideOffset={8}
                  className="w-64 rounded-xl duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:scale-98 data-ending-style:opacity-0 data-ending-style:duration-120 motion-reduce:duration-0"
                >
                  <div className="grid gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <PopoverTitle className="text-sm">
                        Calendar filters
                      </PopoverTitle>
                      {activeFilters > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"

                          onClick={() => {
                            setPersonFilter('')
                            setCategoryFilter('all')
                          }}
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                    <label className="grid gap-2 text-sm font-medium">
                      Person
                      <NativeSelect
                        className="w-full [&>select]:h-10"
                        value={personFilter}
                        onChange={(event) =>
                          setPersonFilter(event.target.value)
                        }
                      >
                        <NativeSelectOption value="">
                          Everyone
                        </NativeSelectOption>
                        {data.people.map((person) => (
                          <NativeSelectOption
                            key={person.employment_id}
                            value={person.employment_id}
                          >
                            {person.first_name} {person.last_name ?? ''}
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </label>
                    <label className="grid gap-2 text-sm font-medium">
                      Leave type
                      <NativeSelect
                        className="w-full [&>select]:h-10"
                        value={categoryFilter}
                        onChange={(event) =>
                          setCategoryFilter(
                            event.target.value as 'all' | LeaveCategory,
                          )
                        }
                      >
                        <NativeSelectOption value="all">
                          All leave types
                        </NativeSelectOption>
                        <NativeSelectOption value="paid">
                          Paid leave
                        </NativeSelectOption>
                        <NativeSelectOption value="unpaid">
                          Unpaid leave
                        </NativeSelectOption>
                        <NativeSelectOption value="wfh">
                          Work from home
                        </NativeSelectOption>
                      </NativeSelect>
                    </label>
                  </div>
                </PopoverPopup>
              </Popover>
            }
          />
        )}
        {data && !isCalendar && (
          <>
            <LeaveTable
              data={data}
              canWrite={canWrite}
              tab={leaveView}
              onTabChange={onLeaveViewChange}
              onDetails={(leave) =>
                setDialog({ type: 'details', leaveId: leave.id })
              }
            />
            <Card className="min-w-0">
              <Collapsible>
                <CollapsibleTrigger
                  render={<Button variant="ghost" />}
                  className="group h-auto min-h-16 w-full justify-between gap-4 rounded-xl px-4 py-4 text-left sm:px-6"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      Balances, leave types and holidays
                    </span>
                    <span className="mt-1 block whitespace-normal text-xs text-muted-foreground">
                      Company settings and employee balances
                    </span>
                  </span>
                  <ChevronDown className="motion-safe:transition-transform group-data-panel-open:rotate-180" />
                </CollapsibleTrigger>
                <CollapsiblePanel className="ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:duration-150 motion-reduce:duration-0">
                  <div className="grid gap-4 border-t p-4 sm:p-6">
                    {canWrite && (
                      <div className="flex justify-end">
                        <Button
                          variant="outline"
                          onClick={() => setDialog({ type: 'policy' })}
                        >
                          New leave type
                        </Button>
                      </div>
                    )}
                    <div className="grid items-start gap-4 lg:grid-cols-2">
                      <PolicyCard
                        data={data}
                        canWrite={canWrite}
                        onEdit={(policy) =>
                          setDialog({ type: 'policy', policy })
                        }
                      />
                      <HolidayCard
                        data={data}
                        canWrite={canWrite}
                        onEdit={(holiday) =>
                          setDialog({ type: 'holiday', holiday })
                        }
                      />
                    </div>
                    <BalanceTable data={data} />
                  </div>
                </CollapsiblePanel>
              </Collapsible>
            </Card>
          </>
        )}
      </div>
      {data && dialog?.type === 'leave' && (
        <LeaveDialog
          data={data}
          mode={dialog.mode}
          employmentId={dialog.employmentId}
          date={dialog.employmentId ? data.today : undefined}
          requireReason={Boolean(dialog.employmentId)}
          onClose={closeDialog}
        />
      )}
      {data && dialog?.type === 'editLeave' && (
        <LeaveDialog
          data={data}
          mode={dialog.leave.entry_type === 'recorded' ? 'recorded' : 'request'}
          leave={dialog.leave}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'details' && selectedLeave && (
        <LeaveDetails
          leave={selectedLeave}
          selectedDay={dialog.date}
          canWrite={canWrite}
          showReviewLink={isCalendar}
          onEdit={() => setDialog({ type: 'editLeave', leave: selectedLeave })}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === 'holiday' && (
        <HolidayDialog holiday={dialog.holiday} onClose={closeDialog} />
      )}
      {dialog?.type === 'policy' && (
        <PolicyDialog policy={dialog.policy} onClose={closeDialog} />
      )}
    </DashboardPage>
  )
}

function LeaveDetails({
  leave,
  selectedDay,
  canWrite,
  showReviewLink,
  onEdit,
  onClose,
}: {
  leave: Leave
  selectedDay?: string
  canWrite: boolean
  showReviewLink: boolean
  onEdit: () => void
  onClose: () => void
}) {
  const [open, setOpen] = useState(true)
  const [confirmation, setConfirmation] = useState<'day' | 'booking' | null>(
    null,
  )
  const action = useTimeOffAction()
  const canManage =
    canWrite && (leave.status === 'approved' || leave.status === 'pending')
  const canRemoveDay =
    canManage &&
    leave.status === 'approved' &&
    Number(leave.duration_days) > 1 &&
    selectedDay &&
    selectedDay >= leave.start_date &&
    selectedDay <= leave.end_date
  const removeDay = confirmation === 'day' && selectedDay
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <DialogPopup className="ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:duration-150 motion-reduce:duration-0">
        <DialogHeader className="shrink-0">
          <DialogTitle>{leave.policy_name}</DialogTitle>
          <DialogDescription>
            {leave.first_name} {leave.last_name}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <dl className="grid gap-4 text-sm">
            <div className="grid gap-2">
              <dt className="text-muted-foreground">Dates</dt>
              <dd className="font-medium">
                {formatDay(leave.start_date, true)}
                {leave.end_date !== leave.start_date &&
                  ` – ${formatDay(leave.end_date, true)}`}
              </dd>
              {canRemoveDay && (
                <dd>
                  <Button
                    variant="link"
                    className="px-0 text-sm"
                    onClick={() => setConfirmation('day')}
                  >
                    Remove {formatDay(selectedDay)}
                  </Button>
                </dd>
              )}
            </div>
            <div className="grid gap-2">
              <dt className="text-muted-foreground">Status</dt>
              <dd className="font-medium capitalize">
                {leave.status === 'pending'
                  ? 'Awaiting approval'
                  : leave.status}
              </dd>
            </div>
            <div className="grid gap-2">
              <dt className="text-muted-foreground">Working days</dt>
              <dd className="font-medium tabular-nums">
                {Number(leave.duration_days)}
              </dd>
            </div>
            {leave.reason && (
              <div className="grid gap-2">
                <dt className="text-muted-foreground">Reason</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {leave.reason}
                </dd>
              </div>
            )}
          </dl>
        </DialogPanel>
        {canManage && (
          <DialogFooter className="shrink-0 sm:items-center">
            <Button
              variant="ghost"
              className="text-red-300 sm:mr-auto"
              onClick={() => setConfirmation('booking')}
            >
              Cancel booking
            </Button>
            {leave.status === 'pending' && showReviewLink && (
              <Button
                variant="outline"
                render={
                  <Link
                    to="/dashboard/calendar/leaves"
                    search={{ view: 'pending' }}
                  />
                }
              >
                Review requests <ChevronRight />
              </Button>
            )}
            <Button onClick={onEdit}>
              <Pencil />
              Edit leave
            </Button>
          </DialogFooter>
        )}
        <AlertDialog
          open={confirmation !== null}
          onOpenChange={(next) => {
            if (!next && !action.isPending) {
              action.reset()
              setConfirmation(null)
            }
          }}
        >
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {removeDay
                  ? `Remove ${formatDay(removeDay)} from this booking?`
                  : 'Cancel this booking?'}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {removeDay
                  ? 'Leave on the other days stays approved.'
                  : 'The booking will disappear from the calendar and remain in leave history.'}
              </AlertDialogDescription>
              {action.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {action.error.message}
                </p>
              )}
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose
                render={<Button variant="ghost" />}
                disabled={action.isPending}
              >
                Go back
              </AlertDialogClose>
              <Button
                variant="destructive"
                loading={action.isPending}
                onClick={() => {
                  action.mutate(
                    removeDay
                      ? {
                          action: 'removeLeaveDay',
                          requestId: leave.id,
                          date: removeDay,
                        }
                      : { action: 'cancel', requestId: leave.id },
                    {
                      onSuccess: () => {
                        appToast.success(
                          removeDay ? 'Day removed' : 'Booking cancelled',
                        )
                        setConfirmation(null)
                        setOpen(false)
                      },
                    },
                  )
                }}
              >
                {removeDay ? 'Remove day' : 'Cancel booking'}
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </DialogPopup>
    </Dialog>
  )
}

function useTimeOffAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: object) => {
      const response = await fetch('/api/time-off', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(data.error ?? 'Could not save.')
      return data
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['time-off'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['me'] })
      void queryClient.invalidateQueries({ queryKey: ['person'] })
    },
  })
}

function initials(first: string, last: string | null) {
  return `${first.charAt(0)}${last?.charAt(0) ?? ''}`.toUpperCase() || '?'
}

function PersonCell({
  first,
  last,
  avatar,
  detail,
}: {
  first: string
  last: string | null
  avatar: string | null
  detail?: string
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className="size-8 shrink-0" aria-hidden="true">
        {avatar && <AvatarImage src={avatar} alt="" />}
        <AvatarFallback className="text-[10px]">
          {initials(first, last)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span className="block break-words text-sm font-medium">
          {first} {last ?? ''}
        </span>
        {detail && (
          <span className="block text-xs text-muted-foreground">{detail}</span>
        )}
      </span>
    </span>
  )
}

function describePolicy(policy: Policy) {
  const category = categoryOf(policy.category)
  if (category === 'wfh') return 'Working remotely. Not counted as time off.'
  if (category === 'unpaid') return 'No balance. Each day is unpaid.'
  const annual = Number(policy.annual_allowance)
  const perMonth = Math.round((annual / 12) * 100) / 100
  const earn = policy.accrues
    ? `${perMonth} ${perMonth === 1 ? 'day' : 'days'} earned each month (${annual} a year)`
    : `${annual} days available from the start of the year`
  const carry =
    Number(policy.carry_forward_limit) > 0
      ? `, up to ${Number(policy.carry_forward_limit)} carried into next year`
      : ', unused days reset each year'
  return `${earn}${carry}.${policy.allow_half_days ? ' Half-days allowed.' : ''}`
}

function PolicyCard({
  data,
  canWrite,
  onEdit,
}: {
  data: Data
  canWrite: boolean
  onEdit: (policy: Policy) => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Leave types</CardTitle>
        <CardDescription>How time away is counted.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.policies.length ? (
          <div className="flex flex-col divide-y">
            {data.policies.map((policy) => (
              <div
                key={policy.id}
                className="flex items-start gap-2 py-3 first:pt-0 last:pb-0"
              >
                <span
                  className={cn(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    categoryStyles[categoryOf(policy.category)].dot,
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{policy.name}</p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {describePolicy(policy)}
                  </p>
                </div>
                {canWrite && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Edit ${policy.name}`}
                    onClick={() => onEdit(policy)}
                  >
                    <Pencil />
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title="No leave types"
            description="Add a leave type to start recording leave."
          />
        )}
      </CardContent>
    </Card>
  )
}

function HolidayCard({
  data,
  canWrite,
  onEdit,
}: {
  data: Data
  canWrite: boolean
  onEdit: (holiday: CalendarHoliday) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const year = data.today.slice(0, 4)
  const list = showAll
    ? data.holidays.filter((holiday) => holiday.date.startsWith(year))
    : data.holidays.filter((holiday) => holiday.date >= data.today).slice(0, 6)
  const remove = useTimeOffAction()
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {showAll ? `Holidays in ${year}` : 'Upcoming holidays'}
        </CardTitle>
        <CardDescription>
          {
            data.holidays.filter((holiday) => holiday.date.startsWith(year))
              .length
          }{' '}
          holidays this year.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {list.length ? (
          <div className="flex flex-col">
            {list.map((holiday) => (
              <div
                key={holiday.id}
                className="group flex items-center gap-2 py-1.5 text-sm"
              >
                <span
                  className={cn(
                    'w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-medium tabular-nums',
                    holidayStyle.chip,
                    holiday.date < data.today && 'opacity-60',
                  )}
                >
                  {formatDay(holiday.date)}
                </span>
                <span className="min-w-0 flex-1 truncate">{holiday.name}</span>
                {holiday.kind === 'public' && (
                  <Badge variant="outline" size="sm">
                    Public
                  </Badge>
                )}
                {canWrite && (
                  <>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Edit ${holiday.name}`}
                      onClick={() => onEdit(holiday)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label={`Delete ${holiday.name}`}
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(
                          {
                            action: 'removeHoliday',
                            holidayId: holiday.id,
                          },
                          { onSuccess: () => appToast.info('Holiday removed') },
                        )
                      }
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="No holidays yet"
            description="Company and public holidays you add show up here."
          />
        )}
        {data.holidays.length > 0 && (
          <Button
            variant="link"
            size="sm"
            className="mt-2 px-0"
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? 'Show upcoming only' : 'Show the whole year'}
          </Button>
        )}
        {remove.isError && (
          <p className="text-xs text-destructive">{remove.error.message}</p>
        )}
      </CardContent>
    </Card>
  )
}

function statusBadge(leave: Leave) {
  if (leave.status === 'pending')
    return (
      <Badge variant="warning" className="text-xs text-amber-300">
        Pending
      </Badge>
    )
  if (leave.status === 'approved')
    return (
      <Badge variant="success" className="text-xs text-emerald-300">
        {leave.entry_type === 'recorded' ? 'Recorded' : 'Approved'}
      </Badge>
    )
  return (
    <Badge variant="secondary" className="text-xs capitalize">
      {leave.status}
    </Badge>
  )
}

function LeaveTable({
  data,
  canWrite,
  tab,
  onTabChange,
  onDetails,
}: {
  data: Data
  canWrite: boolean
  tab: LeaveView
  onTabChange?: (view: LeaveView) => void
  onDetails: (leave: Leave) => void
}) {
  const review = useTimeOffAction()
  const rows = useMemo(() => {
    const list = data.requests.filter((leave) => {
      if (tab === 'pending') return leave.status === 'pending'
      if (tab === 'upcoming')
        return (
          leave.end_date >= data.today &&
          (leave.status === 'approved' || leave.status === 'pending')
        )
      if (tab === 'past') return leave.end_date < data.today
      return true
    })
    return tab === 'upcoming' || tab === 'pending'
      ? [...list].sort((a, b) => a.start_date.localeCompare(b.start_date))
      : list
  }, [data, tab])
  const pendingCount = data.requests.filter(
    (leave) => leave.status === 'pending',
  ).length
  return (
    <Tabs
      className="min-w-0 gap-4"
      value={tab}
      onValueChange={(value) => onTabChange?.(value as LeaveView)}
    >
      <TabsList
        aria-label="Filter leave requests"
        className="max-w-full [&_[data-slot=tab-indicator]]:motion-reduce:duration-0"
      >
        <TabsTab value="upcoming">Upcoming</TabsTab>
        <TabsTab value="pending">
          To review
          {pendingCount ? (
            <Badge variant="secondary" size="sm">
              {pendingCount}
            </Badge>
          ) : null}
        </TabsTab>
        <TabsTab value="past">Past</TabsTab>
        <TabsTab value="all">All</TabsTab>
      </TabsList>
      <TabsPanel value={tab} className="min-w-0">
        {rows.length ? (
          <Card className="min-w-0">
            <ul className="divide-y divide-border px-4 sm:px-6">
              {rows.map((leave) => (
                <li
                  key={leave.id}
                  className="grid gap-2 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onDetails(leave)}
                    className="group grid min-h-12 min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:gap-4"
                  >
                    <span className="min-w-0">
                      <PersonCell
                        first={leave.first_name}
                        last={leave.last_name}
                        avatar={leave.avatar_url}
                        detail={leave.policy_name}
                      />
                      <span className="mt-2 block text-xs text-muted-foreground tabular-nums sm:pl-10">
                        {formatRange(leave.start_date, leave.end_date)} ·{' '}
                        {Number(leave.duration_days)}{' '}
                        {Number(leave.duration_days) === 1
                          ? 'working day'
                          : 'working days'}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {statusBadge(leave)}
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        strokeWidth={1.75}
                      />
                    </span>
                  </button>
                  {canWrite &&
                    (leave.status === 'pending' ||
                      leave.status === 'approved') && (
                      <div className="flex flex-wrap items-center gap-2 md:justify-end">
                        {leave.status === 'pending' && (
                          <>
                            <Button
                              variant="secondary"
                              className="h-10"
                              disabled={review.isPending}
                              aria-label={`Approve ${leave.first_name}'s leave`}
                              onClick={() =>
                                review.mutate({
                                  action: 'review',
                                  requestId: leave.id,
                                  decision: 'approved',
                                })
                              }
                            >
                              Approve
                            </Button>
                            <Button
                              variant="ghost"
                              className="h-10"
                              disabled={review.isPending}
                              aria-label={`Decline ${leave.first_name}'s leave`}
                              onClick={() =>
                                review.mutate({
                                  action: 'review',
                                  requestId: leave.id,
                                  decision: 'declined',
                                })
                              }
                            >
                              Decline
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          className="h-10 text-muted-foreground"
                          disabled={review.isPending}
                          aria-label={`Cancel ${leave.first_name}'s leave`}
                          onClick={() =>
                            review.mutate({
                              action: 'cancel',
                              requestId: leave.id,
                            })
                          }
                        >
                          Cancel
                        </Button>
                      </div>
                    )}
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <div className="rounded-xl border">
            <EmptyState
              icon={Inbox}
              title="Nothing here"
              description={
                tab === 'pending'
                  ? 'No leave is waiting for approval.'
                  : 'No leave in this view.'
              }
            />
          </div>
        )}
        {review.isError && (
          <p className="mt-2 text-sm text-destructive">
            {review.error.message}
          </p>
        )}
      </TabsPanel>
    </Tabs>
  )
}

function BalanceTable({ data }: { data: Data }) {
  const paid = data.policies.filter(
    (policy) => categoryOf(policy.category) === 'paid',
  )
  if (!data.balances.length || !paid.length) return null
  return (
    <section className="min-w-0">
      <div className="mb-3">
        <h2 className="text-base font-semibold">Leave balances</h2>
        <p className="text-sm text-muted-foreground">
          Days left this year: earned so far plus carried over, minus used.
        </p>
      </div>
      <Table variant="card">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Person</TableHead>
            {paid.map((policy) => (
              <TableHead key={policy.id} className="text-right">
                {policy.name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.people.map((person) => (
            <TableRow key={person.employment_id}>
              <TableCell>
                <PersonCell
                  first={person.first_name}
                  last={person.last_name}
                  avatar={person.avatar_url}
                  detail={person.title}
                />
              </TableCell>
              {paid.map((policy) => {
                const balance = data.balances.find(
                  (item) =>
                    item.employment_id === person.employment_id &&
                    item.policy_id === policy.id,
                )
                if (!balance) return <TableCell key={policy.id} />
                return (
                  <TableCell key={policy.id} className="text-right">
                    <span
                      className={cn(
                        'block font-medium tabular-nums',
                        balance.available < 0 && 'text-destructive',
                      )}
                    >
                      {balance.available} left
                    </span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {balance.used} used of{' '}
                      {Math.round((balance.earned + balance.carried) * 10) / 10}
                    </span>
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  )
}

function LeaveDialog({
  data,
  mode,
  leave,
  employmentId: initialEmploymentId,
  date: initialDate,
  requireReason = false,
  onClose,
}: {
  data: Data
  mode: 'request' | 'recorded'
  leave?: Leave
  employmentId?: string
  date?: string
  requireReason?: boolean
  onClose: () => void
}) {
  const [employmentId, setEmploymentId] = useState(
    leave?.employment_id ?? initialEmploymentId ?? '',
  )
  const [policyId, setPolicyId] = useState(
    leave?.leave_policy_id ?? data.policies.at(0)?.id ?? '',
  )
  const [startDate, setStartDate] = useState(
    leave?.start_date ?? initialDate ?? '',
  )
  const [endDate, setEndDate] = useState(leave?.end_date ?? initialDate ?? '')
  const [halfDay, setHalfDay] = useState(Number(leave?.duration_days) === 0.5)
  const [reason, setReason] = useState(leave?.reason ?? '')
  const action = useTimeOffAction()
  const recorded = mode === 'recorded'
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogPopup>
        <DialogHeader className="shrink-0">
          <DialogTitle className={'text-lg font-semibold mb-3 '}>
            {leave
              ? 'Edit leave'
              : recorded
                ? 'Record leave already taken'
                : 'Add a leave request'}
          </DialogTitle>
          {/* <DialogDescription>
            {leave
              ? [leave.first_name, leave.last_name].filter(Boolean).join(' ')
              : recorded
                ? 'For days that have already happened. It is saved as approved.'
                : 'For upcoming days. It stays pending until someone approves it.'}{' '}
            {!leave && 'Weekly offs and holidays are not counted.'}
          </DialogDescription> */}
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault()
            action.mutate(
              {
                ...(leave
                  ? { action: 'updateLeave', requestId: leave.id }
                  : {
                      action: recorded ? 'recordLeave' : 'request',
                      employmentId,
                    }),
                policyId,
                startDate,
                endDate: endDate || startDate,
                halfDay,
                reason,
              },
              {
                onSuccess: () => {
                  appToast.success(
                    leave
                      ? 'Leave updated'
                      : recorded
                        ? 'Leave recorded'
                        : 'Leave request added',
                  )
                  onClose()
                },
                onError: (error) =>
                  appToast.error(
                    'Leave not saved',
                    error,
                    'Could not save leave.',
                  ),
              },
            )
          }}
        >
          <DialogPanel className="flex flex-col gap-4">
            <section className="grid grid-cols-2 gap-2">
              {!leave && (
                <label className="flex flex-col gap-1.5 text-sm ">
                  Person
                  <NativeSelect
                    required
                    value={employmentId}
                    onChange={(event) => setEmploymentId(event.target.value)}
                  >
                    <NativeSelectOption value="">
                      Choose a person
                    </NativeSelectOption>
                    {data.people.map((person) => (
                      <NativeSelectOption
                        key={person.employment_id}
                        value={person.employment_id}
                      >
                        {person.first_name} {person.last_name ?? ''}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </label>
              )}
              <label className="flex flex-col gap-1.5 text-sm ">
                Type
                <NativeSelect
                  required
                  value={policyId}
                  onChange={(event) => setPolicyId(event.target.value)}
                >
                  {data.policies.map((policy) => (
                    <NativeSelectOption key={policy.id} value={policy.id}>
                      {policy.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
            </section>
            <div className="grid gap-4 min-[400px]:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm ">
                From
                <Input
                  required
                  type="date"
                  max={recorded ? data.today : undefined}
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1.5 text-sm ">
                To
                <Input
                  type="date"
                  min={startDate || undefined}
                  max={recorded ? data.today : undefined}
                  value={endDate}
                  placeholder="Same day"
                  onChange={(event) => setEndDate(event.target.value)}
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={halfDay}
                onCheckedChange={(value) => setHalfDay(value === true)}
              />
              Half-day
            </label>
            <label className="flex flex-col gap-1.5 text-sm ">
              Reason{' '}
              {!requireReason && <span className="sr-only">(optional)</span>}
              <Textarea
                required={requireReason}
                value={reason}
                placeholder={
                  requireReason ? 'Why are they unavailable?' : 'Optional'
                }
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {action.isError && (
              <p className="text-sm text-destructive">{action.error.message}</p>
            )}
          </DialogPanel>
          <DialogFooter className="shrink-0">
            <DialogClose render={<Button variant="ghost" />}>
              Cancel
            </DialogClose>
            <Button type="submit" loading={action.isPending}>
              {leave
                ? 'Save changes'
                : recorded
                  ? 'Record leave'
                  : 'Add request'}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

function HolidayDialog({
  holiday,
  onClose,
}: {
  holiday?: CalendarHoliday
  onClose: () => void
}) {
  const [name, setName] = useState(holiday?.name ?? '')
  const [date, setDate] = useState(holiday?.date ?? '')
  const [kind, setKind] = useState(holiday?.kind ?? 'company')
  const action = useTimeOffAction()
  const remove = useTimeOffAction()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{holiday ? 'Edit holiday' : 'Add holiday'}</DialogTitle>
          <DialogDescription>
            Everyone has the day off. Leave on this day is not counted.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault()
            action.mutate(
              holiday
                ? {
                    action: 'updateHoliday',
                    holidayId: holiday.id,
                    name,
                    date,
                    kind,
                  }
                : { action: 'holiday', name, date, kind },
              {
                onSuccess: () => {
                  appToast.success(
                    holiday ? 'Holiday updated' : 'Holiday added',
                  )
                  onClose()
                },
                onError: (error) =>
                  appToast.error(
                    'Holiday not saved',
                    error,
                    'Could not save holiday.',
                  ),
              },
            )
          }}
        >
          <DialogPanel className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Name
              <Input
                required
                value={name}
                placeholder="Diwali"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Date
              <Input
                required
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              Kind
              <ToggleGroup
                variant="outline"
                value={[kind]}
                onValueChange={(value) => {
                  if (value[0]) setKind(value[0])
                }}
                aria-label="Holiday kind"
              >
                <ToggleGroupItem value="public" className="px-3">
                  Public holiday
                </ToggleGroupItem>
                <ToggleGroupItem value="company" className="px-3">
                  Company holiday
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            {(action.isError || remove.isError) && (
              <p className="text-sm text-destructive">
                {(action.error ?? remove.error)?.message}
              </p>
            )}
          </DialogPanel>
          <DialogFooter>
            {holiday && (
              <Button
                type="button"
                variant="destructive-outline"
                className="sm:mr-auto"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(
                    { action: 'removeHoliday', holidayId: holiday.id },
                    {
                      onSuccess: () => {
                        appToast.info('Holiday removed')
                        onClose()
                      },
                      onError: (error) =>
                        appToast.error(
                          'Holiday not removed',
                          error,
                          'Could not remove holiday.',
                        ),
                    },
                  )
                }
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            )}
            <DialogClose render={<Button variant="ghost" />}>
              Cancel
            </DialogClose>
            <Button type="submit" loading={action.isPending}>
              {holiday ? 'Save' : 'Add holiday'}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

function PolicyDialog({
  policy,
  onClose,
}: {
  policy?: Policy
  onClose: () => void
}) {
  const [name, setName] = useState(policy?.name ?? '')
  const [category, setCategory] = useState<LeaveCategory>(
    policy ? categoryOf(policy.category) : 'paid',
  )
  const [perMonth, setPerMonth] = useState(
    policy
      ? String(Math.round((Number(policy.annual_allowance) / 12) * 100) / 100)
      : '1',
  )
  const [accrues, setAccrues] = useState(policy?.accrues ?? true)
  const [carry, setCarry] = useState(
    policy ? String(Number(policy.carry_forward_limit)) : '0',
  )
  const [half, setHalf] = useState(policy?.allow_half_days ?? true)
  const action = useTimeOffAction()
  const remove = useTimeOffAction()
  const annual = Math.round(Number(perMonth || 0) * 12 * 10) / 10
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            {policy ? 'Edit leave type' : 'Add leave type'}
          </DialogTitle>
          <DialogDescription>
            Paid leave builds up a balance. Unpaid leave and work from home are
            just recorded.
          </DialogDescription>
        </DialogHeader>
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault()
            const body = {
              name,
              category,
              annualAllowance: annual,
              accrues,
              carryForwardLimit: Number(carry || 0),
              allowHalfDays: half,
            }
            action.mutate(
              policy
                ? { action: 'updatePolicy', policyId: policy.id, ...body }
                : { action: 'policy', ...body },
              {
                onSuccess: () => {
                  appToast.success(
                    policy ? 'Leave policy updated' : 'Leave policy added',
                  )
                  onClose()
                },
                onError: (error) =>
                  appToast.error(
                    'Leave policy not saved',
                    error,
                    'Could not save leave policy.',
                  ),
              },
            )
          }}
        >
          <DialogPanel className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Name
              <Input
                required
                value={name}
                placeholder="Paid leave"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              Counts as
              <ToggleGroup
                variant="outline"
                value={[category]}
                onValueChange={(value) => {
                  if (value[0]) setCategory(value[0] as LeaveCategory)
                }}
                aria-label="Leave category"
              >
                {(Object.keys(categoryStyles) as LeaveCategory[]).map((key) => (
                  <ToggleGroupItem key={key} value={key} className="px-3">
                    {categoryStyles[key].label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {category === 'paid' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Days earned per month
                    <Input
                      required
                      type="number"
                      min="0"
                      max="30"
                      step="0.25"
                      value={perMonth}
                      onChange={(event) => setPerMonth(event.target.value)}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Carry into next year
                    <Input
                      required
                      type="number"
                      min="0"
                      max={annual}
                      step="0.5"
                      value={carry}
                      onChange={(event) => setCarry(event.target.value)}
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={accrues}
                    onCheckedChange={(value) => setAccrues(value === true)}
                  />
                  Earn it month by month
                </label>
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-5 text-muted-foreground">
                  {annual} days a year.{' '}
                  {accrues
                    ? `Someone who joins in July has ${Math.round(Number(perMonth || 0) * 6 * 10) / 10} days by December.`
                    : 'The full year is available right away.'}{' '}
                  {Number(carry) > 0
                    ? `Up to ${carry} unused days move into next year.`
                    : 'Unused days reset on 1 January.'}
                </p>
              </>
            )}
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={half}
                onCheckedChange={(value) => setHalf(value === true)}
              />
              Allow half-days
            </label>
            {(action.isError || remove.isError) && (
              <p className="text-sm text-destructive">
                {(action.error ?? remove.error)?.message}
              </p>
            )}
          </DialogPanel>
          <DialogFooter>
            {policy && (
              <Button
                type="button"
                variant="destructive-outline"
                className="sm:mr-auto"
                loading={remove.isPending}
                onClick={() =>
                  remove.mutate(
                    { action: 'removePolicy', policyId: policy.id },
                    {
                      onSuccess: () => {
                        appToast.warning('Leave policy removed')
                        onClose()
                      },
                      onError: (error) =>
                        appToast.error(
                          'Leave policy not removed',
                          error,
                          'Could not remove leave policy.',
                        ),
                    },
                  )
                }
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            )}
            <DialogClose render={<Button variant="ghost" />}>
              Cancel
            </DialogClose>
            <Button type="submit" loading={action.isPending}>
              {policy ? 'Save' : 'Add leave type'}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}
