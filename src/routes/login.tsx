import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '#/components/auth-form'
import { validateAuthSearch } from '#/lib/redirect'

export const Route = createFileRoute('/login')({
  validateSearch: validateAuthSearch,
  component: () => <AuthForm mode="login" />,
})
