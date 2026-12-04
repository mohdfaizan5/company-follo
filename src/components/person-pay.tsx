import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { MonthPay } from '#/components/month-pay'
import type { PayData } from '#/components/month-pay'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { shiftMonth } from '#/lib/leave-policy'
import { appToast } from '#/lib/toast'

/** A person's pay by month, on their records page: add salary, manage payments, remove or restore deductions. */
export function PersonPay({ personId, canWrite, salaryAction }: { personId: string; canWrite: boolean; salaryAction?: ReactNode }) {
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['person', personId, 'pay'],
    queryFn: async () => {
      const response = await fetch(`/api/people/${personId}/pay`)
      const payload = await response.json() as PayData & { today: string; error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Could not load pay.')
      return payload
    },
  })
  const change = useMutation({
    mutationFn: async (body: { action: 'waive' | 'restore'; requestId: string }) => {
      const response = await fetch(`/api/people/${personId}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const payload = await response.json() as { error?: string }
      if (!response.ok) throw new Error(payload.error ?? 'Could not change the deduction.')
    },
    onSuccess: (_, body) => appToast.success(body.action === 'waive' ? 'Deduction removed' : 'Deduction restored'),
    onError: (error) => appToast.error('Deduction not changed', error, 'Could not change the deduction.'),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['person', personId] }), queryClient.invalidateQueries({ queryKey: ['me'] })]),
  })
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading pay…</p>
  if (query.isError) return <p className="text-sm text-destructive">{query.error.message}</p>
  const month = chosen ?? query.data.today.slice(0, 7)
  return (
    <MonthPay
      data={query.data}
      month={month}
      manager={{ canWrite, busy: change.isPending, salaryAction: canWrite ? salaryAction : null, onWaive: (requestId, waive) => change.mutate({ action: waive ? 'waive' : 'restore', requestId }) }}
      controls={
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label="Month before" onClick={() => setChosen(shiftMonth(month, -1))}><ChevronLeft /></Button>
          <Input type="month" aria-label="Show month" className="w-40" value={month} onChange={(event) => { if (event.target.value) setChosen(event.target.value) }} />
          <Button size="icon-sm" variant="ghost" aria-label="Month after" onClick={() => setChosen(shiftMonth(month, 1))}><ChevronRight /></Button>
        </div>
      }
    />
  )
}
