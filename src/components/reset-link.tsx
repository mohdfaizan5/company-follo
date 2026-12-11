import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { appToast } from '#/lib/toast'

/** For a person who forgot their password: makes a one-time link to hand to them. */
export function ResetLink({ personId, name }: { personId: string; name: string }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const create = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/people/${personId}/reset-link`, { method: 'POST' })
      const payload = await response.json() as { url?: string; email?: string; error?: string }
      if (!response.ok || !payload.url) throw new Error(payload.error ?? 'Could not create the link.')
      return { url: payload.url, email: payload.email }
    },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['person', personId] }) },
  })
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      appToast.warning('Could not copy', { description: 'Select the link and copy it yourself.' })
    }
  }
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { create.reset(); setCopied(false); setOpen(true) }}><KeyRound data-icon="inline-start" />Reset password</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Reset {name}'s password</DialogTitle>
            <DialogDescription>Creates a link that works once, for one hour. Send it to them yourself, and only to them: whoever opens it can set the password.</DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3 text-sm">
            {create.data && (
              <>
                <p>For the account <span className="font-medium break-all">{create.data.email}</span></p>
                <Input readOnly aria-label="Password reset link" value={create.data.url} onFocus={(event) => event.currentTarget.select()} />
              </>
            )}
            {create.isError && <p role="alert" className="text-destructive">{create.error.message}</p>}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>Close</DialogClose>
            {create.data
              ? <Button onClick={() => void copy(create.data.url)}>{copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}{copied ? 'Copied' : 'Copy link'}</Button>
              : <Button loading={create.isPending} onClick={() => create.mutate()}>Create link</Button>}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  )
}
