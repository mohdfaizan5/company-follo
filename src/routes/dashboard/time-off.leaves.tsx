import { Navigate, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/dashboard/time-off/leaves')({
  component: () => <Navigate to="/dashboard/calendar/leaves" replace />,
})
