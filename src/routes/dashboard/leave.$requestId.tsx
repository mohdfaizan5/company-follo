import { Link, createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { DashboardPage } from '#/components/dashboard-page'
import { LeaveType, ShareLink, StatusBadge, days } from '#/components/my-leave'
import { CardsSkeleton } from '#/components/page-skeletons'
import { formatDay, formatRange } from '#/components/time-off-calendar'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '#/components/ui/card'
import { Textarea } from '#/components/ui/textarea'
import { authClient } from '#/lib/auth-client'
import { WFH_QUESTIONS, WFH_WARNING_DAYS, monthLabel, paidStatusLabel } from '#/lib/leave-policy'
import type { RequestDetails, monthUsage } from '#/lib/leave-policy'

type SharedRequest = {
  id: string; isMine: boolean; canReview: boolean
  person: { name: string; title: string; avatar_url: string | null }
  reason: string | null; details: RequestDetails | null; created_at: string
  parts: { id: string; start_date: string; end_date: string; duration_days: string; status: string; policy_category: string; waived?: boolean }[]
  month: string; usage: ReturnType<typeof monthUsage>
  comments: { id: string; author_name: string; body: string; created_at: string; mine: boolean }[]
}

export const Route = createFileRoute('/dashboard/leave/$requestId')({ component: SharedRequestPage })

function SharedRequestPage() {
  const { requestId } = Route.useParams()
  const { data: session } = authClient.useSession()
  const query = useQuery({
    queryKey: ['leave-request', requestId],
    enabled: Boolean(session?.user),
    refetchInterval: 30_000,
    queryFn: async () => {
      const response = await fetch(`/api/leave/${encodeURIComponent(requestId)}`)
      const payload = await response.json() as SharedRequest & { error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Could not load this request.')
      return payload
    },
  })
  return (
    <DashboardPage title="Leave request" description="One request and the conversation about it." skeleton="profile">
      {query.isPending && <CardsSkeleton />}
      {query.isError && <p className="text-sm text-destructive">{query.error.message}</p>}
      {query.data && <RequestDetail data={query.data} />}
    </DashboardPage>
  )
}

function RequestDetail({ data }: { data: SharedRequest }) {
  const wfh = data.usage.wfh + data.usage.wfhPending
  const pending = data.parts.some((part) => part.status === 'pending')
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-5">
        <Card>
          <CardHeader><CardTitle>{data.person.name}</CardTitle><CardDescription>{data.person.title} · asked on {formatDay(data.created_at.slice(0, 10), true)}</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <div className="divide-y rounded-lg border">
              {data.parts.map((part) => (
                <div key={part.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <LeaveType category={part.policy_category} details={data.details} />
                  <span className="tabular-nums">{formatRange(part.start_date, part.end_date)}</span>
                  <span className="text-muted-foreground tabular-nums">{days(Number(part.duration_days))}</span>
                  {part.policy_category === 'unpaid' && (part.waived ? <span className="text-muted-foreground">Not deducted</span> : <span className="font-medium text-destructive">Salary deducted</span>)}
                  <span className="ml-auto"><StatusBadge status={part.status} /></span>
                </div>
              ))}
            </div>
            <Answer label="Reason" value={data.reason || 'No reason given'} />
            {data.details?.wfh && WFH_QUESTIONS.map((question) => <Answer key={question.key} label={question.label} value={data.details?.wfh?.[question.key] ?? ''} />)}
            {data.canReview && !data.isMine && pending && <Button className="w-fit" render={<Link to="/dashboard/calendar/leaves" search={{ view: 'pending', recordFor: undefined }} />}>Review in Calendar</Button>}
          </CardContent>
        </Card>
        <Discussion data={data} />
      </div>
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader><CardTitle>How things stand</CardTitle><CardDescription>{monthLabel(data.month)}</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <p>{paidStatusLabel(data.usage)}</p>
            <p className="tabular-nums">Unpaid: {days(data.usage.unpaid)} approved, {days(data.usage.unpaidPending)} pending</p>
            <p className="tabular-nums">Work from home: {days(data.usage.wfh)} approved, {days(data.usage.wfhPending)} pending</p>
            {wfh > WFH_WARNING_DAYS && <p className="flex items-start gap-2 text-amber-600 dark:text-amber-400"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{data.isMine ? 'You are' : `${data.person.name} is`} taking a lot of work from home.</p>}
          </CardContent>
        </Card>
        {data.isMine && <Card><CardHeader><CardTitle>Share this request</CardTitle></CardHeader><CardContent><ShareLink requestId={data.id} /></CardContent></Card>}
      </div>
    </div>
  )
}

function Answer({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="whitespace-pre-wrap break-words">{value}</p></div>
}

function Discussion({ data }: { data: SharedRequest }) {
  const [body, setBody] = useState('')
  const queryClient = useQueryClient()
  const post = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/leave/${data.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }) })
      const payload = await response.json() as { error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Could not send the message.')
    },
    onSuccess: () => { setBody(''); void queryClient.invalidateQueries({ queryKey: ['leave-request'] }) },
  })
  return (
    <Card>
      <CardHeader><CardTitle>Discussion</CardTitle><CardDescription>Visible to the person who asked, the owner and HR. No email is sent for new messages.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {data.comments.length ? data.comments.map((comment) => (
          <div key={comment.id}>
            <p className="text-xs text-muted-foreground">{comment.mine ? 'You' : comment.author_name} · {new Date(comment.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
            <p className="whitespace-pre-wrap break-words">{comment.body}</p>
          </div>
        )) : <p className="text-muted-foreground">No messages yet.</p>}
        <form className="flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); if (body.trim()) post.mutate() }}>
          <Textarea aria-label="Message" value={body} maxLength={2000} placeholder="Ask a question or add detail" onChange={(event) => setBody(event.target.value)} />
          {post.isError && <p className="text-destructive">{post.error.message}</p>}
          <Button type="submit" className="w-fit" loading={post.isPending} disabled={!body.trim()}>Send message</Button>
        </form>
      </CardContent>
    </Card>
  )
}
