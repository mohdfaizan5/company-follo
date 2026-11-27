import { Navigate, createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/dashboard/payroll')({
  component: () => <Navigate to="/dashboard/finance" replace />,
})
