import { Badge } from '#/components/ui/badge'
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from '#/components/ui/frame'
import { formatDay } from '#/components/time-off-calendar'
import { money, sortSalaries } from '#/lib/pay'
import type { SalaryRecord } from '#/lib/pay'

export type SalaryEdit = {
  id: string
  summary: string
  changes: Record<string, { from: string | null; to: string | null }>
  created_at: string
  actor_name?: string | null
}

/** Every salary a person has had, newest first, followed by edits made to records after they were entered. */
export function SalaryHistory({
  salaries,
  edits,
  today,
}: {
  salaries: SalaryRecord[]
  edits: SalaryEdit[]
  today: string
}) {
  const sorted = sortSalaries(salaries)
  const rows = sorted
    .map((record, index) => ({ record, previous: sorted[index - 1] }))
    .reverse()
  const corrections = edits.filter(
    (entry) =>
      entry.summary === 'Corrected a salary record' && entry.changes.salary,
  )
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>Salary history</FrameTitle>
        <FrameDescription>
          Monthly salary: what it was, what it changed to and from when.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-4 text-sm">
        {rows.length ? (
          <ol className="flex flex-col divide-y">
            {rows.map(({ record, previous }) => {
              const comparable =
                previous &&
                previous.currency === record.currency &&
                Number(previous.amount) > 0
              const percent = comparable
                ? (Number(record.amount) / Number(previous.amount) - 1) * 100
                : 0
              return (
                <li
                  key={record.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="w-28 shrink-0 text-muted-foreground tabular-nums">
                    {formatDay(record.effective_from, true)}
                  </span>
                  <span className="tabular-nums">
                    {previous ? (
                      <>
                        <span className="text-muted-foreground">
                          {money(previous.amount, previous.currency)} →{' '}
                        </span>
                        <span className="font-medium">
                          {money(record.amount, record.currency)}
                        </span>
                      </>
                    ) : (
                      <>
                        Started at{' '}
                        <span className="font-medium">
                          {money(record.amount, record.currency)}
                        </span>
                      </>
                    )}
                  </span>
                  {comparable && percent !== 0 && (
                    <Badge variant={percent > 0 ? 'success' : 'error'}>
                      {percent > 0 ? 'Increase' : 'Decrease'}{' '}
                      {Math.abs(percent).toFixed(1).replace(/\.0$/, '')}%
                    </Badge>
                  )}
                  {record.effective_from > today && (
                    <Badge variant="outline">Upcoming</Badge>
                  )}
                  {record.notes && (
                    <span className="w-full break-words text-muted-foreground sm:pl-31">
                      {record.notes}
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="text-muted-foreground">No salary on record yet.</p>
        )}
        {corrections.length > 0 && (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="font-medium">Edits to records</p>
            {corrections.map((entry) => (
              <p key={entry.id} className="text-muted-foreground">
                {formatDay(entry.created_at.slice(0, 10), true)}
                {entry.actor_name ? ` · ${entry.actor_name}` : ''}: was{' '}
                {entry.changes.salary.from}, changed to{' '}
                <span className="text-foreground">
                  {entry.changes.salary.to}
                </span>
              </p>
            ))}
          </div>
        )}
      </FramePanel>
    </Frame>
  )
}
