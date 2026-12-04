import { createFileRoute } from '@tanstack/react-router'
import { AuthForm } from '#/components/auth-form'
import { validateAuthSearch } from '#/lib/redirect'

export const Route = createFileRoute('/signup')({
  validateSearch: validateAuthSearch,
  component: () => <AuthForm mode="signup" />,
})
