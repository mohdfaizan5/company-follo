import { createFileRoute } from '@tanstack/react-router'
import { Building2, CalendarDays, ShieldCheck, Users } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DashboardPage } from '#/components/dashboard-page'
import { TableSkeleton } from '#/components/page-skeletons'
import { Badge } from '#/components/ui/badge'
import {
  Frame,
  FrameDescription,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from '#/components/ui/frame'
import { useWorkspace, workspaceQueryOptions } from '#/lib/workspace-client'
import type { Workspace } from '#/lib/workspace-client'
import { Checkbox } from '#/components/ui/checkbox'
import { Switch } from '#/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import { CompanyLogoUpload } from '#/components/employee-uploads'
import { appToast } from '#/lib/toast'

type PermissionRule = {
  role: 'hr_admin' | 'employee'
  resource:
    | 'overview'
    | 'people'
    | 'calendar'
    | 'docs'
    | 'payroll'
    | 'expenses'
    | 'agent'
  read: boolean
  write: boolean
}
const resources = [
  { key: 'overview', label: 'Overview', detail: 'Company summary' },
  {
    key: 'people',
    label: 'People',
    detail: 'Profiles, contacts and uploaded documents',
  },
  {
    key: 'calendar',
    label: 'Calendar',
    detail: 'Holidays, leave and balances',
  },
  { key: 'docs', label: 'Docs', detail: 'Company rules and SOPs' },
  { key: 'payroll', label: 'Finance', detail: 'Payments and compensation' },
  {
    key: 'expenses',
    label: 'Expenses',
    detail: 'Company and people-linked expenses',
  },
  {
    key: 'agent',
    label: 'Agent',
    detail: 'CompanyFollo Agent and its approved actions',
  },
] as const

export const Route = createFileRoute('/dashboard/settings')({
  loader: async ({ context }) => {
    if (typeof window === 'undefined') return
    await context.queryClient.ensureQueryData(workspaceQueryOptions)
  },
  component: Settings,
})

function Settings() {
  return (
    <DashboardPage
      title="Settings"
      description="The company and access details behind your workspace."
      skeleton="form"
    >
      <SettingsContent />
    </DashboardPage>
  )
}

function SettingsContent() {
  const { data: workspace } = useWorkspace(true)
  if (!workspace) return null
  const isOwner = workspace.role === 'owner'
  const canChangeCompany =
    workspace.role !== 'employee' && (workspace.limits?.company ?? true)
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Frame>
          <FrameHeader>
            <FrameTitle className="flex items-center gap-2">
              <Building2 className="size-4 text-muted-foreground" />
              Company
            </FrameTitle>
            <FrameDescription>Your current company details.</FrameDescription>
          </FrameHeader>
          <FramePanel className="flex flex-col gap-5">
            <CompanyLogoUpload
              logoUrl={workspace.logo_url}
              companyName={workspace.company_name}
              canEdit={canChangeCompany}
            />
            <dl className="grid gap-3 text-sm">
              <Setting
                label="Organization"
                value={workspace.organization_name}
              />
              <Setting label="Company" value={workspace.company_name} />
              <Setting
                label="Default currency"
                value={workspace.default_currency}
              />
            </dl>
            {workspace.role !== 'employee' && !canChangeCompany && (
              <p className="text-xs text-muted-foreground">
                Only the owner can change the logo and company settings.
              </p>
            )}
          </FramePanel>
        </Frame>
        <YourAccess workspace={workspace} />
      </div>
      {workspace.role !== 'employee' && (
        <WorkWeek
          workingDays={workspace.working_days}
          canEdit={canChangeCompany}
        />
      )}
      {isOwner && <PermissionMatrix />}
      {isOwner && <MemberLimits />}
    </div>
  )
}

const roleLabel = {
  owner: 'Owner',
  hr_admin: 'HR admin',
  employee: 'Employee',
} as const

/** What this person can do here, in plain words, so nobody has to guess why a button is missing. */
function YourAccess({ workspace }: { workspace: Workspace }) {
  const limits = workspace.limits
  const area = (key: keyof Workspace['permissions']) => {
    const rule = workspace.permissions[key]
    return rule.write ? 'edit' : rule.read ? 'view' : 'none'
  }
  const rows: { label: string; state: 'edit' | 'view' | 'none' }[] =
    workspace.role === 'employee'
      ? []
      : [
          { label: 'People', state: area('people') },
          { label: 'Calendar and leave', state: area('calendar') },
          { label: 'Company docs', state: area('docs') },
          { label: 'Finance and payroll', state: area('payroll') },
          { label: 'Expenses', state: area('expenses') },
          {
            label: 'Private details',
            state: limits?.sensitive === false ? 'none' : 'edit',
          },
          {
            label: 'Company settings',
            state: limits?.company === false ? 'view' : 'edit',
          },
          {
            label: 'Letting people go',
            state: limits?.offboarding === false ? 'none' : 'edit',
          },
        ]
  const badge = {
    edit: { variant: 'success', text: 'Full access' },
    view: { variant: 'info', text: 'View only' },
    none: { variant: 'secondary', text: 'No access' },
  } as const
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" />
          Your access
        </FrameTitle>
        <FrameDescription>
          What you can see and change in this workspace.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <dl>
          <Setting label="Role" value={roleLabel[workspace.role]} />
        </dl>
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2 border-t pt-3 text-sm">
            {rows.map((row) => (
              <li
                key={row.label}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-muted-foreground">{row.label}</span>
                <Badge variant={badge[row.state].variant}>
                  {badge[row.state].text}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        {workspace.role === 'hr_admin' && (
          <p className="text-xs text-muted-foreground">
            The owner decides these. Ask them if you need something changed.
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

const weekdays = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '0', label: 'Sun' },
]

function WorkWeek({
  workingDays,
  canEdit,
}: {
  workingDays: number[]
  canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: async (days: number[]) => {
      const response = await fetch('/api/workspace', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workingDays: days }),
      })
      const payload = (await response.json()) as { error?: string }
      if (!response.ok)
        throw new Error(payload.error ?? 'Could not save working days.')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace'] })
      void queryClient.invalidateQueries({ queryKey: ['time-off'] })
      appToast.success('Work week saved')
    },
    onError: (error) =>
      appToast.error(
        'Work week not saved',
        error,
        'Could not save working days.',
      ),
  })
  const offDays = weekdays
    .filter((day) => !workingDays.includes(Number(day.value)))
    .map((day) => day.label)
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle className="flex items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" />
          Work week
        </FrameTitle>
        <FrameDescription>
          Leave is only counted on working days. Days off are greyed out in the
          calendar.
        </FrameDescription>
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <ToggleGroup
          multiple
          variant="outline"
          value={workingDays.map(String)}
          disabled={!canEdit || save.isPending}
          onValueChange={(value) => {
            if (canEdit && value.length) save.mutate(value.map(Number))
          }}
          aria-label="Working days"
        >
          {weekdays.map((day) => (
            <ToggleGroupItem key={day.value} value={day.value} className="w-12">
              {day.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-sm text-muted-foreground">
          {offDays.length
            ? `${offDays.join(', ')} ${offDays.length === 1 ? 'is a' : 'are'} weekly day${offDays.length === 1 ? '' : 's'} off.`
            : 'Every day is a working day.'}
          {!canEdit && ' Only the owner can change the work week.'}
        </p>
        {save.isError && (
          <p role="alert" className="text-sm text-destructive">
            {save.error.message}
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

function PermissionMatrix() {
  const queryClient = useQueryClient()
  const rules = useQuery({
    queryKey: ['permissions'],
    queryFn: async () => {
      const response = await fetch('/api/permissions')
      const payload = (await response.json()) as {
        rules?: PermissionRule[]
        error?: string
      }
      if (!response.ok)
        throw new Error(payload.error ?? 'Could not load permissions.')
      return payload.rules ?? []
    },
  })
  const save = useMutation({
    mutationFn: async (rule: PermissionRule) => {
      const response = await fetch('/api/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      })
      const payload = (await response.json()) as { error?: string }
      if (!response.ok)
        throw new Error(payload.error ?? 'Could not save permission.')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['permissions'] })
      void queryClient.invalidateQueries({ queryKey: ['workspace'] })
      appToast.success('Permission updated')
    },
    onError: (error) =>
      appToast.error(
        'Permission not saved',
        error,
        'Could not save permission.',
      ),
  })
  function toggle(
    rule: PermissionRule,
    action: 'read' | 'write',
    checked: boolean,
  ) {
    save.mutate({
      ...rule,
      read:
        action === 'write' && checked
          ? true
          : action === 'read'
            ? checked
            : rule.read,
      write:
        action === 'read' && !checked
          ? false
          : action === 'write'
            ? checked
            : rule.write,
    })
  }
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-muted-foreground" />
          Role permissions
        </FrameTitle>
        <FrameDescription>
          What every HR admin and employee can read or change. Owner access is
          always full. Limit a single HR admin further below.
        </FrameDescription>
      </FrameHeader>
      <FramePanel>
        {rules.isPending && <TableSkeleton rows={6} />}
        {rules.isError && (
          <p className="text-sm text-destructive">{rules.error.message}</p>
        )}
        {save.isError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {save.error.message}
          </p>
        )}
        {rules.data && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="pb-3 font-medium">Area</th>
                  <th className="pb-3 text-center font-medium" colSpan={2}>
                    HR admin
                  </th>
                  <th className="pb-3 text-center font-medium" colSpan={2}>
                    Employee
                  </th>
                </tr>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="pb-2" />
                  <th className="pb-2 text-center font-medium">Read</th>
                  <th className="pb-2 text-center font-medium">Write</th>
                  <th className="pb-2 text-center font-medium">Read</th>
                  <th className="pb-2 text-center font-medium">Write</th>
                </tr>
              </thead>
              <tbody>
                {resources.map((resource) => (
                  <tr key={resource.key} className="border-b last:border-0">
                    <th scope="row" className="py-3 pr-4 font-medium">
                      {resource.label}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {resource.detail}
                      </span>
                    </th>
                    {(['hr_admin', 'employee'] as const).flatMap((role) => {
                      const rule = rules.data.find(
                        (item) =>
                          item.resource === resource.key && item.role === role,
                      )
                      if (!rule) return []
                      return (['read', 'write'] as const).map((action) => (
                        <td
                          key={`${role}-${action}`}
                          className="py-3 text-center"
                        >
                          <Checkbox
                            aria-label={`${role === 'hr_admin' ? 'HR admin' : 'Employee'} can ${action} ${resource.label}`}
                            checked={rule[action]}
                            disabled={save.isPending}
                            onCheckedChange={(value) =>
                              toggle(rule, action, value === true)
                            }
                          />
                        </td>
                      ))
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          To create payments, a role also needs People read access to choose an
          employee. Employee access starts restricted until you grant it.
        </p>
      </FramePanel>
    </Frame>
  )
}

type MemberLimitsValue = {
  finance: boolean
  sensitive: boolean
  activity: 'all' | 'own'
  company: boolean
  offboarding: boolean
}
type HrMember = {
  id: string
  name: string
  email: string
  limits: MemberLimitsValue
}

const limitSwitches: {
  key: string
  label: string
  detail: string
  value: (limits: MemberLimitsValue) => boolean
  next: (limits: MemberLimitsValue, on: boolean) => MemberLimitsValue
}[] = [
  {
    key: 'finance',
    label: 'Finance',
    detail: 'Payroll, salary history and expenses',
    value: (limits) => limits.finance,
    next: (limits, on) => ({ ...limits, finance: on }),
  },
  {
    key: 'sensitive',
    label: 'Private details',
    detail: 'Address, notes and uploaded documents',
    value: (limits) => limits.sensitive,
    next: (limits, on) => ({ ...limits, sensitive: on }),
  },
  {
    key: 'activity',
    label: 'Everyone’s activity',
    detail: 'Off shows only the entries they wrote themselves',
    value: (limits) => limits.activity === 'all',
    next: (limits, on) => ({ ...limits, activity: on ? 'all' : 'own' }),
  },
  {
    key: 'company',
    label: 'Company settings',
    detail: 'Change the logo and the work week. Off means view only',
    value: (limits) => limits.company,
    next: (limits, on) => ({ ...limits, company: on }),
  },
  {
    key: 'offboarding',
    label: 'Letting people go',
    detail: 'End or restore someone’s employment',
    value: (limits) => limits.offboarding,
    next: (limits, on) => ({ ...limits, offboarding: on }),
  },
]

/** Per-person limits for HR admins, on top of the role rules above. Each switch saves on change. */
function MemberLimits() {
  const queryClient = useQueryClient()
  const members = useQuery({
    queryKey: ['members'],
    queryFn: async () => {
      const response = await fetch('/api/members')
      const payload = (await response.json()) as {
        members?: HrMember[]
        error?: string
      }
      if (!response.ok)
        throw new Error(payload.error ?? 'Could not load HR admins.')
      return payload.members ?? []
    },
  })
  const save = useMutation({
    mutationFn: async (input: {
      membershipId: string
      limits: MemberLimitsValue
    }) => {
      const response = await fetch('/api/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const payload = (await response.json()) as { error?: string }
      if (!response.ok)
        throw new Error(payload.error ?? 'Could not save access limits.')
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members'] })
      appToast.success('Access updated')
    },
    onError: (error) =>
      appToast.error(
        'Access not saved',
        error,
        'Could not save access limits.',
      ),
  })
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle className="flex items-center gap-2">
          <Users className="size-4 text-muted-foreground" />
          HR admin access
        </FrameTitle>
        <FrameDescription>
          Limit what each HR admin can see or do, on top of the role
          permissions. They always see role, level, department, manager, emails
          and phone. Changes apply on their next page load.
        </FrameDescription>
      </FrameHeader>
      {members.isPending && (
        <FramePanel>
          <TableSkeleton rows={2} />
        </FramePanel>
      )}
      {members.isError && (
        <FramePanel>
          <p className="text-sm text-destructive">{members.error.message}</p>
        </FramePanel>
      )}
      {members.data?.length === 0 && (
        <FramePanel>
          <p className="text-sm text-muted-foreground">
            No HR admins yet. Invite one from a person’s profile and choose what
            they can see.
          </p>
        </FramePanel>
      )}
      {members.data?.map((member) => (
        <FramePanel key={member.id} className="flex flex-col gap-4">
          <div>
            <p className="font-medium">{member.name}</p>
            <p className="text-xs text-muted-foreground">{member.email}</p>
          </div>
          <ul className="flex flex-col gap-3">
            {limitSwitches.map((item) => (
              <li
                key={item.key}
                className="flex items-start justify-between gap-4"
              >
                <div className="text-sm">
                  <p>{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                </div>
                <Switch
                  aria-label={`${member.name}: ${item.label}`}
                  checked={item.value(member.limits)}
                  disabled={save.isPending}
                  onCheckedChange={(value) =>
                    save.mutate({
                      membershipId: member.id,
                      limits: item.next(member.limits, value === true),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </FramePanel>
      ))}
    </Frame>
  )
}

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b pb-3 last:border-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}
