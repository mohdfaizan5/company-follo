import { Link, createFileRoute } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { authClient } from '#/lib/auth-client'

export const Route = createFileRoute('/reset-password')({
  validateSearch: (search): { token?: string } => ({ token: typeof search.token === 'string' ? search.token : undefined }),
  component: ResetPasswordPage,
})

function ResetPasswordPage() {
  const { token } = Route.useSearch()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  // Submitting before the page is interactive would reload it without the token.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const reset = useMutation({
    mutationFn: async () => {
      if (password !== repeat) throw new Error('The two passwords do not match.')
      const result = await authClient.resetPassword({ newPassword: password, token })
      if (result.error) throw new Error(result.error.code === 'INVALID_TOKEN' ? 'This link has expired or was already used. Ask for a new one.' : result.error.message ?? 'Could not set the password.')
    },
  })
  return (
    <main className="grid min-h-svh place-items-center bg-background px-5 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 block text-center text-sm font-semibold no-underline">CompanyFollo</Link>
        <Card>
          <CardHeader>
            <CardTitle>{reset.isSuccess ? 'Password changed' : 'Set a new password'}</CardTitle>
            <CardDescription>{reset.isSuccess ? 'Sign in with your new password.' : token ? 'At least 8 characters. Common and leaked passwords are refused.' : 'This link is incomplete. Ask your workspace owner or HR for a new one.'}</CardDescription>
          </CardHeader>
          <CardContent>
            {reset.isSuccess ? <Button className="w-full" render={<Link to="/login" />}>Go to sign in</Button> : token && (
              <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); reset.mutate() }}>
                <label className="flex flex-col gap-1.5 text-sm font-medium">New password<Input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
                <label className="flex flex-col gap-1.5 text-sm font-medium">Repeat it<Input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} /></label>
                {reset.isError && <p role="alert" className="text-sm text-destructive">{reset.error.message}</p>}
                <Button type="submit" disabled={!ready} loading={reset.isPending}>Set password</Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
