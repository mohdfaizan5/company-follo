import { createFileRoute } from '@tanstack/react-router'
import { TimeOffPage } from './calendar'
import type { LeaveView } from './calendar'

export const Route = createFileRoute('/dashboard/calendar/leaves')({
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
