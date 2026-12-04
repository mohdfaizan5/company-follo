import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { DashboardPage } from '#/components/dashboard-page'
import { EmptyState } from '#/components/empty-state'
import { LeaveTable } from '#/components/my-leave'
import { TableSkeleton } from '#/components/page-skeletons'
import { meQueryOptions } from '#/routes/dashboard/me'

export const Route = createFileRoute('/dashboard/my-history')({
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    void context.queryClient.prefetchQuery(meQueryOptions)
  },
  component: MyHistoryPage,
})

function MyHistoryPage() {
  const me = useQuery(meQueryOptions)
  return (
    <DashboardPage title="My leave history" description="Every leave and work-from-home entry." skeleton="table">
      {me.isPending && <TableSkeleton />}
      {me.isError && <p className="text-sm text-destructive">{me.error.message}</p>}
      {me.data && (me.data.person
        ? <LeaveTable leave={me.data.leave} emptyTitle="No leave yet" emptyDescription="Your requests and the leave HR records for you show up here." />
        : <EmptyState icon={FileText} title="Your record isn't linked yet" description="Ask HR to add you in People with this email address." />)}
    </DashboardPage>
  )
}
