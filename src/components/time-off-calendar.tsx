import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Card } from '#/components/ui/card'
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { cn } from '#/lib/utils'

export type CalendarHoliday = {
  id: string
  name: string
  kind: string
  date: string
}
export type CalendarLeave = {
  id: string
  employment_id?: string
  first_name: string
  last_name: string | null
  policy_name: string
  policy_category: string
  start_date: string
  end_date: string
  status: string
  reason: string | null
  duration_days?: string
}
export type LeaveCategory = 'paid' | 'unpaid' | 'wfh'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Colour per leave category, shared with the legend and the leave table. */
export const categoryStyles: Record<
  LeaveCategory,
  { label: string; chip: string; dot: string }
> = {
  paid: {
    label: 'Paid leave',
    chip: 'bg-emerald-500/12 text-emerald-300',
    dot: 'bg-emerald-500',
  },
  unpaid: {
    label: 'Unpaid leave',
    chip: 'bg-red-500/12 text-red-300',
    dot: 'bg-red-500',
  },
  wfh: {
    label: 'Work from home',
    chip: 'bg-sky-500/12 text-sky-300',
    dot: 'bg-sky-500',
  },
}
export const holidayStyle = {
  chip: 'bg-violet-500/12 text-violet-300',
  dot: 'bg-violet-500',
}

export function categoryOf(value: string): LeaveCategory {
  return value === 'unpaid' || value === 'wfh' ? value : 'paid'
}

export function formatDay(date: string, withYear = false) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: withYear ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
}

export function formatRange(start: string, end: string) {
  return start === end
    ? formatDay(start)
    : `${formatDay(start)} – ${formatDay(end)}`
}

function iso(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
}

function weekday(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay()
}

function monthCells(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1))
  const offset = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const count = Math.ceil((offset + days) / 7) * 7
  return Array.from({ length: count }, (_, index) => {
    const date = iso(year, month, index - offset + 1)
    return { date, inMonth: index >= offset && index < offset + days }
  })
}

type DayInfo = { holiday?: CalendarHoliday; leaves: CalendarLeave[] }
type EventActions = {
  onHolidayClick?: (holiday: CalendarHoliday) => void
  onLeaveClick?: (leave: CalendarLeave) => void
}

const PRESS =
  'motion-safe:transition-[scale,background-color] motion-safe:duration-150 motion-safe:active:scale-[0.97]'

export function TimeOffCalendar({
  holidays,
  requests,
  today,
  workingDays,
  onHolidayClick,
  onLeaveClick,
  selectedEmploymentId,
  showAgenda = false,
  filters,
}: EventActions & {
  holidays: CalendarHoliday[]
  requests: CalendarLeave[]
  today: string
  workingDays: number[]
  selectedEmploymentId?: string
  showAgenda?: boolean
  filters?: ReactNode
}) {
  const [view, setView] = useState<'month' | 'year'>('month')
  const [cursor, setCursor] = useState(() => dateCursor(today))
  const [selectedDate, setSelectedDate] = useState<string | null>(
    showAgenda ? today : null,
  )

  const working = useMemo(() => new Set(workingDays), [workingDays])
  const days = useMemo(() => {
    const map = new Map<string, DayInfo>()
    const at = (date: string) => {
      let info = map.get(date)
      if (!info) map.set(date, (info = { leaves: [] }))
      return info
    }
    for (const holiday of holidays) at(holiday.date).holiday = holiday
    for (const leave of requests) {
      if (selectedEmploymentId && leave.employment_id !== selectedEmploymentId)
        continue
      if (leave.status !== 'approved' && leave.status !== 'pending') continue
      const end = Date.parse(`${leave.end_date}T00:00:00Z`)
      for (
        let ms = Date.parse(`${leave.start_date}T00:00:00Z`);
        ms <= end;
        ms += 86400000
      ) {
        const date = new Date(ms).toISOString().slice(0, 10)
        if (!working.has(weekday(date)) || map.get(date)?.holiday) continue
        at(date).leaves.push(leave)
      }
    }
    return map
  }, [holidays, requests, selectedEmploymentId, working])

  const nextHoliday = holidays
    .filter((holiday) => holiday.date >= today)
    .reduce<CalendarHoliday | undefined>(
      (next, holiday) => (!next || holiday.date < next.date ? holiday : next),
      undefined,
    )

  function shift(step: number) {
    setCursor((current) => {
      if (view === 'year') return { ...current, year: current.year + step }
      const month = current.month + step
      return {
        year: current.year + Math.floor(month / 12),
        month: ((month % 12) + 12) % 12,
      }
    })
    setSelectedDate(null)
  }

  function pickDate(date: string) {
    setSelectedDate(date)
    setCursor(dateCursor(date))
    setView('month')
  }

  const agenda = selectedDate ? (
    <DayAgenda
      key={selectedDate}
      date={selectedDate}
      today={today}
      info={days.get(selectedDate)}
      weeklyOff={!working.has(weekday(selectedDate))}
      onHolidayClick={onHolidayClick}
      onLeaveClick={onLeaveClick}
    />
  ) : (
    <div className="grid gap-2">
      <h2 className="text-base font-semibold tracking-tight">Day agenda</h2>
      <p className="text-sm text-muted-foreground">
        Select a date to see its events.
      </p>
    </div>
  )

  return (
    <div
      className={cn(
        'grid min-w-0 items-start gap-4',
        showAgenda && 'xl:grid-cols-[minmax(0,1fr)_17rem] xl:gap-8',
      )}
    >
      <Card className="min-w-0">
        <div className="grid gap-4 px-4 pt-4 sm:px-6 sm:pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              aria-live="polite"
              className="text-lg font-semibold tracking-tight tabular-nums sm:text-xl"
            >
              {view === 'year'
                ? cursor.year
                : `${MONTHS[cursor.month]} ${cursor.year}`}
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                className={cn('h-10 px-2 sm:h-10', PRESS)}
                onClick={() => {
                  setCursor(dateCursor(today))
                  setSelectedDate(today)
                }}
              >
                Today
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={cn('size-10 sm:size-10', PRESS)}
                aria-label={
                  view === 'year' ? 'Previous year' : 'Previous month'
                }
                onClick={() => shift(-1)}
              >
                <ChevronLeft strokeWidth={1.75} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className={cn('size-10 sm:size-10', PRESS)}
                aria-label={view === 'year' ? 'Next year' : 'Next month'}
                onClick={() => shift(1)}
              >
                <ChevronRight strokeWidth={1.75} />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup
              className="rounded-xl border bg-background/55"
              value={[view]}
              onValueChange={(value) => {
                if (value[0] === 'month' || value[0] === 'year')
                  setView(value[0])
              }}
              aria-label="Calendar view"
            >
              <ToggleGroupItem
                value="month"
                className={cn(
                  'h-10 rounded-lg px-4 text-muted-foreground data-pressed:bg-accent data-pressed:text-foreground sm:h-10',
                  PRESS,
                )}
              >
                Month
              </ToggleGroupItem>
              <ToggleGroupItem
                value="year"
                className={cn(
                  'h-10 rounded-lg px-4 text-muted-foreground data-pressed:bg-accent data-pressed:text-foreground sm:h-10',
                  PRESS,
                )}
              >
                Year
              </ToggleGroupItem>
            </ToggleGroup>
            {filters}
          </div>
        </div>
        {view === 'month' ? (
          <MonthGrid
            year={cursor.year}
            month={cursor.month}
            days={days}
            today={today}
            working={working}
            onHolidayClick={onHolidayClick}
            onLeaveClick={onLeaveClick}
            selectedDate={selectedDate}
            onDateSelect={setSelectedDate}
          />
        ) : (
          <YearGrid
            year={cursor.year}
            days={days}
            today={today}
            working={working}
            onPickMonth={(month) => {
              setCursor({ year: cursor.year, month })
              setSelectedDate(null)
              setView('month')
            }}
          />
        )}
        {!showAgenda && selectedDate && (
          <div className="border-t p-4 sm:p-6">{agenda}</div>
        )}
        <CalendarLegend />
      </Card>
      {showAgenda && (
        <aside
          aria-label="Calendar details"
          className="grid min-w-0 gap-4 sm:max-xl:grid-cols-2"
        >
          <Card className="min-w-0 p-4 sm:p-6">{agenda}</Card>
          <Card className="min-w-0">
            <div className="grid gap-2 p-4 sm:p-6">
              <h2 className="text-base font-semibold tracking-tight">
                Next holiday
              </h2>
              {nextHoliday ? (
                <button
                  type="button"
                  className={cn(
                    'flex min-h-12 min-w-0 items-center gap-4 rounded-lg text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                    PRESS,
                  )}
                  onClick={() => pickDate(nextHoliday.date)}
                >
                  <CalendarDays
                    className="size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-medium">
                      {nextHoliday.name}
                    </span>
                    <span className="block text-xs leading-5 text-muted-foreground">
                      {formatDay(nextHoliday.date, true)}
                    </span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No upcoming holidays scheduled.
                </p>
              )}
            </div>
          </Card>
        </aside>
      )}
    </div>
  )
}

function dateCursor(date: string) {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) - 1 }
}

function CalendarLegend() {
  return (
    <div
      className="flex flex-wrap gap-x-4 gap-y-2 border-t px-4 py-4 text-xs text-muted-foreground sm:px-6"
      aria-label="Calendar legend"
      role="group"
    >
      {Object.values(categoryStyles).map(({ label, dot }) => (
        <span key={label} className="flex items-center gap-2">
          <span className={cn('size-2 rounded-full', dot)} />
          {label}
        </span>
      ))}
      <span className="flex items-center gap-2">
        <span className={cn('size-2 rounded-full', holidayStyle.dot)} /> Holiday
      </span>
      <span className="flex items-center gap-2">
        <span className="size-2 rounded-full border border-dashed border-foreground/70" />{' '}
        Pending
      </span>
    </div>
  )
}

function MonthGrid({
  year,
  month,
  days,
  today,
  working,
  onHolidayClick,
  onLeaveClick,
  selectedDate,
  onDateSelect,
}: EventActions & {
  year: number
  month: number
  days: Map<string, DayInfo>
  today: string
  working: Set<number>
  selectedDate: string | null
  onDateSelect: (date: string) => void
}) {
  return (
    <div className="@container p-2 sm:p-4">
      <div className="grid grid-cols-7 py-2 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border bg-border">
        {monthCells(year, month).map(({ date, inMonth }) => {
          const info = days.get(date)
          const leaves = info?.leaves ?? []
          const total = leaves.length + Number(Boolean(info?.holiday))
          const selected = date === selectedDate
          const off = !working.has(weekday(date))
          const markers = [
            ...new Set(
              leaves.map((leave) => categoryOf(leave.policy_category)),
            ),
          ]
          return (
            <div
              key={date}
              className={cn(
                'relative isolate min-h-12 min-w-0 bg-card @min-[35rem]:min-h-24',
                off && 'bg-muted',
                !inMonth && 'bg-background text-muted-foreground',
                selected && 'z-10 ring-1 ring-inset ring-primary',
              )}
            >
              <button
                type="button"
                onClick={() => onDateSelect(date)}
                aria-label={`${formatDay(date, true)}${off ? ', weekly off' : ''}${total ? `, ${total} ${total === 1 ? 'event' : 'events'}` : ''}`}
                aria-pressed={selected}
                aria-current={date === today ? 'date' : undefined}
                className="absolute inset-0 flex cursor-pointer flex-col items-center gap-0.5 rounded-sm px-1 pt-1 outline-none hover:bg-white/4 focus-visible:z-20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[35rem]:items-start @min-[35rem]:p-2"
              >
                <span
                  className={cn(
                    'grid size-6 place-items-center rounded-full text-xs font-medium tabular-nums',
                    date === today && 'bg-primary text-primary-foreground',
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                <span
                  aria-hidden="true"
                  className="flex items-center gap-0.5 @min-[35rem]:hidden"
                >
                  {info?.holiday && (
                    <span
                      className={cn('size-1.5 rounded-full', holidayStyle.dot)}
                    />
                  )}
                  {markers.map((category) => (
                    <span
                      key={category}
                      className={cn(
                        'size-2 rounded-full',
                        leaves.some(
                          (leave) =>
                            categoryOf(leave.policy_category) === category &&
                            leave.status === 'approved',
                        )
                          ? categoryStyles[category].dot
                          : 'border border-dashed border-foreground/70',
                      )}
                    />
                  ))}
                </span>
              </button>
              <div className="pointer-events-none relative hidden min-w-0 flex-col gap-1 px-2 pt-9 pb-2 @min-[35rem]:flex">
                {info?.holiday && (
                  <EventChip
                    className={holidayStyle.chip}
                    onClick={
                      onHolidayClick
                        ? () => onHolidayClick(info.holiday!)
                        : undefined
                    }
                  >
                    {info.holiday.name}
                  </EventChip>
                )}
                {leaves.slice(0, 2).map((leave) => (
                  <EventChip
                    key={leave.id}
                    className={cn(
                      categoryStyles[categoryOf(leave.policy_category)].chip,
                      leave.status === 'pending' &&
                        'border-current border-dashed bg-transparent',
                    )}
                    onClick={
                      onLeaveClick ? () => onLeaveClick(leave) : undefined
                    }
                  >
                    {leave.first_name} {leave.last_name}
                  </EventChip>
                ))}
                {leaves.length > 2 && (
                  <span className="px-1 text-[11px] text-muted-foreground">
                    +{leaves.length - 2} more
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function EventChip({
  className,
  onClick,
  children,
}: {
  className: string
  onClick?: () => void
  children: ReactNode
}) {
  const styles = cn(
    'block min-w-0 truncate rounded-md border border-transparent px-1.5 py-0.5 text-left text-[11px] font-medium',
    className,
  )
  if (!onClick) return <span className={styles}>{children}</span>
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        styles,
        'pointer-events-auto cursor-pointer outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      {children}
    </button>
  )
}

function DayAgenda({
  date,
  today,
  info,
  weeklyOff,
  onHolidayClick,
  onLeaveClick,
}: EventActions & {
  date: string
  today: string
  info?: DayInfo
  weeklyOff: boolean
}) {
  const leaves = info?.leaves ?? []
  function leaveEvent(leave: CalendarLeave) {
    return (
      <AgendaEvent
        key={leave.id}
        label={[leave.first_name, leave.last_name].filter(Boolean).join(' ')}
        detail={
          leave.status === 'pending'
            ? `${leave.policy_name} · Pending`
            : leave.policy_name
        }
        dot={categoryStyles[categoryOf(leave.policy_category)].dot}
        onClick={onLeaveClick ? () => onLeaveClick(leave) : undefined}
      />
    )
  }
  const { holiday } = info ?? {}
  return (
    <div className="grid min-w-0 gap-4">
      <div aria-live="polite" className="grid gap-2">
        <h2 className="text-base font-semibold tracking-tight">Day agenda</h2>
        <p className="text-sm text-muted-foreground">
          {date === today ? 'Today · ' : ''}
          {formatDay(date, true)}
        </p>
      </div>
      {holiday && (
        <AgendaEvent
          label={holiday.name}
          detail={
            holiday.kind === 'public' ? 'Public holiday' : 'Company holiday'
          }
          dot={holidayStyle.dot}
          onClick={onHolidayClick ? () => onHolidayClick(holiday) : undefined}
        />
      )}
      {leaves.length > 0 && (
        <div className="grid gap-2">
          {leaves.slice(0, 4).map(leaveEvent)}
          {leaves.length > 4 && (
            <Collapsible>
              <CollapsibleTrigger
                render={<Button variant="ghost" />}
                className="group h-10 px-2 text-muted-foreground"
              >
                Show {leaves.length - 4} more
                <ChevronDown className="motion-safe:transition-transform group-data-panel-open:rotate-180" />
              </CollapsibleTrigger>
              <CollapsiblePanel className="ease-[cubic-bezier(0.23,1,0.32,1)] data-ending-style:duration-150 motion-reduce:duration-0">
                <div className="grid gap-2 pt-2">
                  {leaves.slice(4).map(leaveEvent)}
                </div>
              </CollapsiblePanel>
            </Collapsible>
          )}
        </div>
      )}
      {!holiday && leaves.length === 0 && (
        <p className="text-sm leading-5 text-muted-foreground">
          {weeklyOff ? 'Weekly day off.' : 'No leave or holidays on this date.'}
        </p>
      )}
    </div>
  )
}

function AgendaEvent({
  label,
  detail,
  dot,
  onClick,
}: {
  label: string
  detail: string
  dot: string
  onClick?: () => void
}) {
  const content = (
    <>
      <span
        className={cn('mt-2 size-2 shrink-0 rounded-full', dot)}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-medium">{label}</span>
        <span className="block break-words text-xs leading-5 text-muted-foreground">
          {detail}
        </span>
      </span>
      {onClick && (
        <ChevronRight
          className="mt-1 size-4 shrink-0 text-muted-foreground"
          aria-hidden="true"
          strokeWidth={1.75}
        />
      )}
    </>
  )
  const styles =
    'flex min-h-12 w-full min-w-0 items-start gap-2 rounded-lg py-2 text-left'
  if (!onClick) return <div className={styles}>{content}</div>
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        styles,
        'cursor-pointer outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
        PRESS,
      )}
    >
      {content}
    </button>
  )
}

function YearGrid({
  year,
  days,
  today,
  working,
  onPickMonth,
}: {
  year: number
  days: Map<string, DayInfo>
  today: string
  working: Set<number>
  onPickMonth: (month: number) => void
}) {
  return (
    <div className="grid gap-8 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
      {MONTHS.map((name, month) => (
        <div key={name}>
          <button
            type="button"
            onClick={() => onPickMonth(month)}
            className="mb-2 min-h-10 rounded-lg px-2 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
          >
            {name}
          </button>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px]">
            {WEEKDAYS.map((day) => (
              <span key={day} className="text-muted-foreground">
                {day[0]}
              </span>
            ))}
            {monthCells(year, month).map(({ date, inMonth }) => {
              if (!inMonth) return <span key={date} />
              const info = days.get(date)
              const off = !working.has(weekday(date))
              const leave = info?.leaves[0]
              const label = [
                info?.holiday?.name,
                ...(info?.leaves.map(
                  (item) => `${item.first_name}: ${item.policy_name}`,
                ) ?? []),
              ]
                .filter(Boolean)
                .join('\n')
              return (
                <span
                  key={date}
                  title={label || undefined}
                  className={cn(
                    'relative grid aspect-square place-items-center rounded tabular-nums',
                    off && 'text-muted-foreground',
                    info?.holiday && cn(holidayStyle.chip, 'font-medium'),
                    !info?.holiday &&
                      leave &&
                      categoryStyles[categoryOf(leave.policy_category)].chip,
                    date === today && 'ring-1 ring-primary',
                  )}
                >
                  {Number(date.slice(8))}
                </span>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
