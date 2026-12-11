import { Link } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { AlertTriangle, CalendarDays, Check, Copy, Mail } from 'lucide-react'
import { DeductionMeter } from '#/components/deduction-meter'
import { EmptyState } from '#/components/empty-state'
import { payCalendar, payFor } from '#/components/month-pay'
import { categoryOf, categoryStyles, formatRange } from '#/components/time-off-calendar'
import { Alert } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Radio, RadioGroup } from '#/components/ui/radio-group'
import { Switch } from '#/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#/components/ui/table'
import { Textarea } from '#/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import {
  MIN_REASON_LENGTH, OFFICE_YES, WFH_QUESTIONS, WFH_WARNING_DAYS, monthLabel, monthUsage, paidStatusLabel, splitLeave, wfhAnswerValid, workingDatesBetween,
} from '#/lib/leave-policy'
import type { PayChoice, RequestDetails, WfhAnswers } from '#/lib/leave-policy'
import { costOfDays, money } from '#/lib/pay'
import { appToast } from '#/lib/toast'
import { cn } from '#/lib/utils'
import type { Leave, Me } from '#/routes/dashboard/me'

export function useMeAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: object) => {
      const response = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const payload = await response.json() as { id?: string; error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Could not save.')
      return payload
    },
    // Also after a refusal: the usual cause is that this page was showing an out-of-date paid-leave status.
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: ['me'] }) },
  })
}

export const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/** What an employee sees a booking called: their own two choices, not the names of HR's leave types. */
export function LeaveType({ category, details }: { category: string; details?: RequestDetails | null }) {
  const key = categoryOf(category)
  const style = categoryStyles[key]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium', style.chip)}>
      <span className={cn('size-1.5 rounded-full', style.dot)} />{style.label}{details?.sick ? ' · Sick' : ''}
    </span>
  )
}

export function StatusBadge({ status }: { status: string }) {
  if (status === 'pending') return <Badge variant="warning">Awaiting approval</Badge>
  if (status === 'approved') return <Badge variant="success">Approved</Badge>
  return <Badge variant="secondary" className="capitalize">{status}</Badge>
}

function PayImpact({ leave }: { leave: Leave }) {
  const category = categoryOf(leave.policy_category)
  if (leave.status !== 'approved' && leave.status !== 'pending') return <span className="text-muted-foreground">—</span>
  if (category === 'wfh') return <span className="text-muted-foreground">No effect</span>
  if (category === 'paid') return <span className="text-muted-foreground">Paid</span>
  if (leave.details?.waived) return <span className="text-muted-foreground">Not deducted</span>
  return <span className="text-amber-600 dark:text-amber-400">{days(Number(leave.duration_days))} {leave.status === 'approved' ? 'deducted' : 'deducted if approved'}</span>
}

export function LeaveTable({ leave, emptyTitle, emptyDescription }: { leave: Leave[]; emptyTitle: string; emptyDescription: string }) {
  const cancel = useMeAction()
  if (!leave.length) return <div className="rounded-xl border"><EmptyState icon={CalendarDays} title={emptyTitle} description={emptyDescription} /></div>
  return (
    <>
      <Table variant="card">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Type</TableHead>
            <TableHead>Dates</TableHead>
            <TableHead className="text-right">Days</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Pay</TableHead>
            <TableHead className="text-right"><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leave.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <LeaveType category={item.policy_category} details={item.details} />
                {item.reason && <span className="mt-1 block max-w-56 truncate text-xs text-muted-foreground">{item.reason}</span>}
              </TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{formatRange(item.start_date, item.end_date)}</TableCell>
              <TableCell className="text-right tabular-nums">{Number(item.duration_days)}</TableCell>
              <TableCell><StatusBadge status={item.status} /></TableCell>
              <TableCell className="whitespace-nowrap text-sm"><PayImpact leave={item} /></TableCell>
              <TableCell className="whitespace-nowrap text-right">
                <Button size="xs" variant="outline" render={<Link to="/dashboard/leave/$requestId" params={{ requestId: item.request_group_id ?? item.id }} />}>Open &amp; share</Button>
                {item.status === 'pending' && <Button size="xs" variant="ghost" disabled={cancel.isPending} onClick={() => cancel.mutate({ action: 'cancelRequest', requestId: item.request_group_id ?? item.id }, { onSuccess: () => appToast.info('Request cancelled') })}>Cancel</Button>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {cancel.isError && <p className="mt-2 text-sm text-destructive">{cancel.error.message}</p>}
    </>
  )
}

export function ShareLink({ requestId }: { requestId: string }) {
  const [copied, setCopied] = useState(false)
  const url = typeof window === 'undefined' ? '' : `${window.location.origin}/dashboard/leave/${requestId}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      appToast.warning('Could not copy', { description: 'Select the link and copy it yourself.' })
    }
  }
  const mail = `mailto:?subject=${encodeURIComponent('My leave request')}&body=${encodeURIComponent(`Here is my request. Sign in to open it and reply:\n${url}`)}`
  return (
    <div className="flex flex-col gap-2">
      <Input readOnly aria-label="Link to this request" value={url} onFocus={(event) => event.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => void copy()}>{copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}{copied ? 'Copied' : 'Copy link'}</Button>
        <Button size="sm" variant="outline" render={<a href={mail} />}><Mail data-icon="inline-start" />Share by email</Button>
      </div>
      <p className="text-xs text-muted-foreground">Only you, the owner and HR can open it, after signing in.</p>
    </div>
  )
}

// The setup switch starts off, which is an answer; the office question waits to be answered.
const emptyAnswers: WfhAnswers = { work: '', availability: '', setup: 'No', office: '' }

/** The employee's request form: "Leave" or "Work from home", with the pay effect spelled out before sending. */
export function RequestDialog({ data, onClose }: { data: Me; onClose: () => void }) {
  const [type, setType] = useState<'leave' | 'wfh'>('leave')
  const [sick, setSick] = useState(false)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [halfDay, setHalfDay] = useState(false)
  const [reason, setReason] = useState('')
  const [answers, setAnswers] = useState<WfhAnswers>(emptyAnswers)
  /** The number of unpaid days the employee ticked for; changing the dates asks again. */
  const [accepted, setAccepted] = useState(0)
  const [sentId, setSentId] = useState<string | null>(null)
  const action = useMeAction()

  const monthStart = `${data.today.slice(0, 7)}-01`
  const joined = data.person?.start_date ?? monthStart
  const earliest = joined > monthStart ? joined : monthStart
  const end = endDate && endDate >= startDate ? endDate : startDate
  const singleDay = Boolean(startDate) && startDate === end
  const half = halfDay && singleDay
  const holidays = new Set(data.holidays.map((holiday) => holiday.date))
  const workingDays = data.company.working_days
  const dates = startDate ? workingDatesBetween(startDate, end, workingDays, holidays) : []
  const usageOf = (month: string) => monthUsage(data.leave, month, workingDays, holidays)
  const month = (startDate || data.today).slice(0, 7)
  const usage = usageOf(month)
  const months = dates.length ? [...new Set(dates.map((date) => date.slice(0, 7)))] : [month]
  const paidAvailable = months.some((item) => usageOf(item).paidLeft >= (half ? 0.5 : 1))
  // Not a choice: the first leave of a month takes the paid day.
  const pay: PayChoice = paidAvailable ? 'paid' : 'unpaid'
  const segments = type === 'leave' ? splitLeave(dates, half, pay === 'paid', (item) => usageOf(item).paidLeft) : []
  const paidDays = segments.filter((item) => item.pay === 'paid').reduce((sum, item) => sum + item.days, 0)
  const unpaidDays = segments.filter((item) => item.pay === 'unpaid').reduce((sum, item) => sum + item.days, 0)
  // What this request would take out of each month's salary; null where no salary is on record.
  const costs = months.map((item) => {
    const unpaid = segments.filter((segment) => segment.pay === 'unpaid' && segment.start.startsWith(item))
    const amounts = unpaid.map((segment) => costOfDays(data.salaries, dates.filter((date) => date >= segment.start && date <= segment.end), half ? 0.5 : 1, payCalendar(data)))
    const amount = amounts.some((value) => value === null) ? null : Math.round(amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0) * 100) / 100
    return { month: item, amount, count: unpaid.length, pay: payFor(data, item) }
  }).filter((item) => item.count > 0)
  const currency = costs[0]?.pay.salary?.currency ?? data.company.currency
  const cost = costs.some((item) => item.amount === null) ? null : costs.reduce((sum, item) => sum + (item.amount ?? 0), 0)
  const costText = cost === null ? '' : money(cost, currency)
  const wfhTotals = type === 'wfh'
    ? months.map((item) => {
      const current = usageOf(item)
      const adding = half ? 0.5 : dates.filter((date) => date.startsWith(item)).length
      return { month: item, total: current.wfh + current.wfhPending + adding }
    }).filter((item) => item.total > WFH_WARNING_DAYS)
    : []
  // Said above the button, so a disabled Send is never a mystery; the field at fault is often scrolled out of view.
  const missing = (() => {
    if (!dates.length) return 'Pick the dates to send this.'
    if (type === 'wfh') {
      const short = MIN_REASON_LENGTH - reason.trim().length
      if (short > 0) return `Add ${short} more ${short === 1 ? 'character' : 'characters'} to “Why do you need to work from home?”`
      const open = WFH_QUESTIONS.find((question) => !wfhAnswerValid(question, answers[question.key].trim()))
      return open ? `Complete your answer to “${open.label}”` : ''
    }
    if (!reason.trim()) return 'Add a reason to send this.'
    return unpaidDays > 0 && accepted !== unpaidDays ? 'Tick the box to accept the salary deduction.' : ''
  })()
  const ready = !missing

  function send(event: React.FormEvent) {
    event.preventDefault()
    if (!ready) return
    action.mutate(
      { action: 'requestLeave', type, pay, sick, startDate, endDate: end, halfDay: half, reason, wfh: answers, acceptedUnpaidDays: unpaidDays },
      { onSuccess: (result) => setSentId(result.id ?? null), onError: (error) => appToast.error('Request not sent', error, 'Could not send the request.') },
    )
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogPopup>
        {sentId ? (
          <>
            <DialogHeader>
              <DialogTitle>Request sent</DialogTitle>
              <DialogDescription>It is waiting for approval. Share this link if you want to talk it through.</DialogDescription>
            </DialogHeader>
            <DialogPanel><ShareLink requestId={sentId} /></DialogPanel>
            <DialogFooter>
              <DialogClose render={<Button variant="ghost" />}>Done</DialogClose>
              <Button render={<Link to="/dashboard/leave/$requestId" params={{ requestId: sentId }} />}>Open request</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Request leave</DialogTitle>
              <DialogDescription>HR or the owner reviews it. Weekly offs and holidays are not counted.</DialogDescription>
            </DialogHeader>
            <form className="contents" onSubmit={send}>
              <DialogPanel className="flex flex-col gap-4">
                <RadioGroup aria-label="What do you need?" value={type} onValueChange={(value) => { setType(value as 'leave' | 'wfh'); setAccepted(0) }} className="grid grid-cols-2 gap-3">
                  <Option value="leave" selected={type === 'leave'} title="Leave" note="Time off" />
                  <Option value="wfh" selected={type === 'wfh'} title="Work from home" note="Working, not in office" />
                </RadioGroup>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5 text-sm font-medium">From<Input required type="date" min={earliest} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
                  <label className="flex flex-col gap-1.5 text-sm font-medium">To<Input type="date" min={startDate || earliest} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
                </div>
                {singleDay && <label className="flex items-center gap-2 text-sm"><Checkbox checked={halfDay} onCheckedChange={(value) => setHalfDay(value === true)} />Half-day</label>}
                {startDate && !dates.length && <p className="text-sm text-destructive">There are no working days in these dates.</p>}

                {type === 'leave' ? (
                  <>
                    <RadioGroup aria-label="Pay" value={pay} className="gap-2">
                      <Option value="paid" selected={pay === 'paid'} disabled={!paidAvailable} title="Paid leave"
                        note={paidAvailable ? `Used automatically on your first leave day in ${monthLabel(month)}` : `${paidStatusLabel(usage)} in ${monthLabel(month)}`} />
                      <Option value="unpaid" selected={pay === 'unpaid'} disabled={paidAvailable} title="Unpaid leave" note={paidAvailable ? 'Applies to the days after your paid day' : 'Salary is deducted for each day'} />
                    </RadioGroup>
                    <label className="flex items-center gap-2 text-sm"><Checkbox checked={sick} onCheckedChange={(value) => setSick(value === true)} />This is sick leave</label>
                    {unpaidDays > 0 && (
                      <Alert variant="error" role="alert" className="flex flex-col gap-2">
                        <p className="flex items-start gap-2 font-semibold text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{costText ? `${costText} will be deducted from your salary for ${days(unpaidDays)}.` : `Salary will be deducted for ${days(unpaidDays)}.`}</p>
                        <ul className="text-sm">
                          {segments.map((segment) => <li key={segment.start}>{formatRange(segment.start, segment.end)}: {days(segment.days)} {segment.pay === 'paid' ? 'paid' : 'unpaid, deducted from salary'}</li>)}
                        </ul>
                        {costs.map((item) => item.amount !== null && item.pay.gross !== null && (
                          <div key={item.month} className="rounded-lg border bg-background p-3">
                            <DeductionMeter gross={item.pay.gross} deducted={Math.min(item.pay.gross, item.pay.deducted + item.pay.pending)} atRisk={item.amount} currency={currency}
                              label={`${monthLabel(item.month)} pay with this request`} atRiskLabel="This request" deductedLabel="Earlier unpaid leave" />
                          </div>
                        ))}
                        {cost === null && <p className="text-sm">The amount cannot be shown because your salary is not on record for these dates. Ask HR.</p>}
                        {cost !== null && <p className="text-xs text-muted-foreground">An estimate from your salary and the working days in the month.{costs.some((item) => item.pay.pending > 0) ? ' Earlier unpaid leave includes requests still waiting for approval.' : ''}</p>}
                        <label className="flex items-start gap-2 text-sm font-medium"><Checkbox className="mt-0.5" checked={accepted === unpaidDays} onCheckedChange={(value) => setAccepted(value === true ? unpaidDays : 0)} />I understand {costText ? `about ${costText}` : 'my salary'} will be deducted{costText ? ' from my salary' : ''} for {days(unpaidDays)}.</label>
                      </Alert>
                    )}
                    {unpaidDays === 0 && paidDays > 0 && <p className="text-sm text-muted-foreground">{days(paidDays)} paid. Nothing is deducted.</p>}
                    <label className="flex flex-col gap-1.5 text-sm font-medium">Reason<Textarea required value={reason} maxLength={500} placeholder={sick ? 'What is wrong, and when do you expect to be back?' : 'Why do you need this time off?'} onChange={(event) => setReason(event.target.value)} /></label>
                  </>
                ) : (
                  <>
                    {wfhTotals.length > 0 && (
                      <Alert variant="warning" role="alert" className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        <p><span className="font-semibold">You are taking a lot of work from home.</span> With this request it is {wfhTotals.map((item) => `${days(item.total)} in ${monthLabel(item.month)}`).join(' and ')}. Expect questions about it.</p>
                      </Alert>
                    )}
                    <label className="flex flex-col gap-1.5 text-sm font-medium">Why do you need to work from home?
                      <Textarea required value={reason} maxLength={500} placeholder="Give the real reason" onChange={(event) => setReason(event.target.value)} />
                      <span className="text-xs font-normal text-muted-foreground">At least {MIN_REASON_LENGTH} characters ({reason.trim().length} so far).</span>
                    </label>
                    {WFH_QUESTIONS.map((question) => (
                      <WfhQuestion key={question.key} question={question} value={answers[question.key]} onChange={(value) => setAnswers((current) => ({ ...current, [question.key]: value }))} />
                    ))}
                  </>
                )}
                {action.isError && <p role="alert" className="text-sm text-destructive">{action.error.message}</p>}
              </DialogPanel>
              {missing && <p id="request-missing" role="status" className="px-6 py-2 text-sm text-amber-600 dark:text-amber-400">{missing}</p>}
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
                <Button type="submit" loading={action.isPending} disabled={!ready} aria-describedby={missing ? 'request-missing' : undefined}>{unpaidDays > 0 ? `Send request (${days(unpaidDays)} unpaid)` : 'Send request'}</Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogPopup>
    </Dialog>
  )
}

function WfhQuestion({ question, value, onChange }: { question: (typeof WFH_QUESTIONS)[number]; value: string; onChange: (value: string) => void }) {
  if (question.kind === 'switch') {
    return (
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        {question.label}
        <span className="flex shrink-0 items-center gap-2">
          <span className="w-7 text-right text-muted-foreground" aria-hidden="true">{value}</span>
          <Switch checked={value === 'Yes'} onCheckedChange={(checked) => onChange(checked ? 'Yes' : 'No')} />
        </span>
      </label>
    )
  }
  if (question.kind === 'yesno') {
    const yes = value.startsWith(OFFICE_YES)
    return (
      <div className="flex flex-col gap-2 text-sm font-medium">
        <div className="flex items-center justify-between gap-3">
          {question.label}
          <ToggleGroup className="shrink-0 rounded-lg border bg-muted/40 p-0.5" size="sm" aria-label={question.label} value={yes ? ['yes'] : value === 'No' ? ['no'] : []}
            onValueChange={(next) => { if (next[0]) onChange(next[0] === 'yes' ? OFFICE_YES : 'No') }}>
            {['yes', 'no'].map((item) => <ToggleGroupItem key={item} value={item} className="rounded-md px-3 text-muted-foreground data-pressed:bg-primary data-pressed:text-primary-foreground">{item === 'yes' ? 'Yes' : 'No'}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        {yes && <Textarea autoFocus required aria-label={question.placeholder} value={value.slice(OFFICE_YES.length)} maxLength={500 - OFFICE_YES.length} placeholder={question.placeholder} onChange={(event) => onChange(OFFICE_YES + event.target.value)} />}
      </div>
    )
  }
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">{question.label}
      <Textarea required value={value} maxLength={500} placeholder={question.placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function Option({ value, title, note, selected, disabled }: { value: string; title: string; note: string; selected: boolean; disabled?: boolean }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm', selected && 'border-primary bg-primary/5', disabled && 'cursor-not-allowed opacity-60')}>
      <Radio value={value} disabled={disabled} className="mt-0.5" />
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-xs text-muted-foreground">{note}</span></span>
    </label>
  )
}
