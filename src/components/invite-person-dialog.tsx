import { Link } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import { NativeSelect, NativeSelectOption } from '#/components/ui/native-select'
import { personName } from '#/lib/people-client'
import type { Invitation } from '#/lib/people-client'
import { appToast } from '#/lib/toast'

/** Invite dialog (controlled): makes a one-time setup link for the person's personal email. */
export function InvitePerson({
  person,
  isOwner,
  invitation,
  previousRole,
  open,
  onOpenChange,
}: {
  person: {
    id: string
    first_name: string
    last_name: string | null
    /** Left out by the people list, which doesn't load personal emails. */
    personal_email?: string | null
  }
  isOwner: boolean
  invitation: Invitation
  /** Role on the last invitation, so re-inviting doesn't silently change it. */
  previousRole?: 'employee' | 'hr_admin' | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [chosenRole, setRole] = useState<'employee' | 'hr_admin' | null>(null)
  const role =
    chosenRole ?? (isOwner && previousRole ? previousRole : 'employee')
  const again = invitation === 'pending' || invitation === 'expired'
  const missingEmail = person.personal_email === null
  const [preset, setPreset] = useState<'limited' | 'full'>('limited')
  const [copied, setCopied] = useState(false)
  const invite = useMutation({
    mutationFn: async () => {
      const response = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ personId: person.id, role, preset }),
      })
      const payload = (await response.json()) as {
        url?: string
        error?: string
      }
      if (!response.ok || !payload.url)
        throw new Error(payload.error ?? 'Could not create invitation.')
      return payload.url
    },
    onSuccess: () => {
      appToast.success('Setup link created', {
        description: 'Copy it and send it to the person.',
      })
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ['person', person.id] }),
        queryClient.invalidateQueries({ queryKey: ['people'] }),
      ])
    },
    onError: (error) =>
      appToast.error(
        'Setup link not created',
        error,
        'Could not create the invitation.',
      ),
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          invite.reset()
          setRole(null)
          setCopied(false)
        }
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>
            {again ? 'Re-invite' : 'Invite'} {personName(person)}
          </DialogTitle>
          <DialogDescription>
            Make a one-time setup link for{' '}
            {person.personal_email || 'their personal email'}. The link expires
            in 7 days.
            {again && ' Any earlier link stops working.'}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {isOwner ? (
            <Field>
              <FieldLabel>Access role</FieldLabel>
              <NativeSelect
                className="w-full"
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as 'employee' | 'hr_admin')
                }
              >
                <NativeSelectOption value="employee">
                  Employee
                </NativeSelectOption>
                {isOwner && (
                  <NativeSelectOption value="hr_admin">
                    HR admin
                  </NativeSelectOption>
                )}
              </NativeSelect>
            </Field>
          ) : (
            <p className="text-sm">
              They will join as an <strong>employee</strong>: their own profile,
              leave and company docs.
            </p>
          )}
          {role === 'hr_admin' && (
            <Field>
              <FieldLabel>What can they see?</FieldLabel>
              <NativeSelect
                className="w-full"
                value={preset}
                onChange={(event) =>
                  setPreset(event.target.value as 'limited' | 'full')
                }
              >
                <NativeSelectOption value="limited">
                  HR without finance and private details
                </NativeSelectOption>
                <NativeSelectOption value="full">
                  Full HR access
                </NativeSelectOption>
              </NativeSelect>
              <p className="text-xs leading-5 text-muted-foreground">
                {preset === 'limited'
                  ? 'They see each person’s role, level, department, manager, emails and phone. They do not see address, notes, documents, pay history, payroll or expenses, or activity written by others. They cannot change company settings or let people go. You can change any of this later in Settings.'
                  : 'They see everything their role permissions allow.'}
              </p>
            </Field>
          )}
          <p
            hidden={!isOwner}
            className="text-xs leading-5 text-muted-foreground"
          >
            Their role controls which areas they can read or change. The owner
            can edit permissions in Settings.
          </p>
          {missingEmail && (
            <p role="alert" className="text-sm text-destructive">
              Add a personal email before inviting this person.{' '}
              <Link
                to="/dashboard/people/$personId/edit"
                params={{ personId: person.id }}
                className="underline underline-offset-4"
              >
                Add email
              </Link>
            </p>
          )}
          {invite.data && (
            <Field>
              <FieldLabel>Setup link</FieldLabel>
              <Input
                readOnly
                value={invite.data}
                onFocus={(event) => event.target.select()}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(invite.data)
                    .then(() => {
                      setCopied(true)
                      appToast.info('Setup link copied')
                    })
                    .catch((error) =>
                      appToast.error(
                        'Link not copied',
                        error,
                        'Could not copy the setup link.',
                      ),
                    )
                }}
              >
                {copied ? 'Copied' : 'Copy link'}
              </Button>
            </Field>
          )}
          {invite.isError && (
            <p role="alert" className="text-sm text-destructive">
              {invite.error.message}
            </p>
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Close</DialogClose>
          <Button
            type="button"
            loading={invite.isPending}
            disabled={missingEmail}
            onClick={() => invite.mutate()}
          >
            <UserRound data-icon="inline-start" />
            {invite.data
              ? 'Regenerate link'
              : again
                ? 'Create new link'
                : 'Create link'}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}
