import { Navigate, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/dashboard/time-off')({
  component: () => <Navigate to="/dashboard/calendar" replace />,
})
