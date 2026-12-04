import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { CompanyDocs } from '#/components/company-docs'
import { DashboardPage } from '#/components/dashboard-page'
import { CardsSkeleton } from '#/components/page-skeletons'
import { meQueryOptions } from '#/routes/dashboard/me'

/** Docs for people without access to the docs workspace: all published company docs, read-only. */
export const Route = createFileRoute('/dashboard/my-docs')({
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    void context.queryClient.prefetchQuery(meQueryOptions)
  },
  component: MyDocsPage,
})

function MyDocsPage() {
  const me = useQuery(meQueryOptions)
  return (
    <DashboardPage title="Docs" description="Company policies and guides.">
      {me.isPending && <CardsSkeleton />}
      {me.isError && <p className="text-sm text-destructive">{me.error.message}</p>}
      {me.data && <CompanyDocs docs={me.data.docs} />}
    </DashboardPage>
  )
}
