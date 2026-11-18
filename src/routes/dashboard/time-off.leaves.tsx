import { createFileRoute } from '@tanstack/react-router'
import { TimeOffPage } from './time-off'
import type { LeaveView } from './time-off'

export const Route = createFileRoute('/dashboard/time-off/leaves')({
  validateSearch: (search): { view?: LeaveView } => ({
    view:
      search.view === 'pending' ||
      search.view === 'past' ||
      search.view === 'all'
        ? search.view
        : undefined,
  }),
  component: LeavesPage,
})

function LeavesPage() {
  const { view } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <TimeOffPage
      mode="leaves"
      leaveView={view}
      onLeaveViewChange={(next) =>
        void navigate({
          search: { view: next === 'upcoming' ? undefined : next },
          replace: true,
          resetScroll: false,
        })
      }
    />
  )
}
