import { expect, test } from 'bun:test'
import { betterAuth } from 'better-auth'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { createResetToken, resetRefusal } from './password-reset'

test('a created link sets a new password once, with the installed Better Auth', async () => {
  const auth = betterAuth({
    baseURL: 'http://localhost', secret: 'test-secret-only-used-in-this-test-0123456789',
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    emailAndPassword: { enabled: true },
  })
  const email = 'person@example.test'
  const { user } = await auth.api.signUpEmail({ body: { email, name: 'Person', password: 'first-test-value-91' } })
  const token = await createResetToken((await auth.$context).internalAdapter, user.id)
  await auth.api.resetPassword({ body: { token, newPassword: 'second-test-value-47' } })
  await expect(auth.api.signInEmail({ body: { email, password: 'first-test-value-91' } })).rejects.toThrow()
  expect((await auth.api.signInEmail({ body: { email, password: 'second-test-value-47' } })).user.id).toBe(user.id)
  await expect(auth.api.resetPassword({ body: { token, newPassword: 'third-test-value-12' } })).rejects.toThrow()
})

test('who may reset whom', () => {
  const ask = (actorRole: string, targetRole: string, extra: object = {}) => resetRefusal({ actorRole, targetRole, isSelf: false, inOtherCompany: false, ...extra })
  expect(ask('owner', 'employee')).toBeNull()
  expect(ask('owner', 'hr_admin')).toBeNull()
  expect(ask('hr_admin', 'employee')).toBeNull()
  expect(ask('hr_admin', 'hr_admin')).toContain('Only the owner')
  expect(ask('hr_admin', 'owner')).toContain('cannot be reset')
  expect(ask('employee', 'employee')).toContain('Only the owner or HR')
  expect(ask('owner', 'employee', { isSelf: true })).toContain('your own')
  expect(ask('owner', 'employee', { inOtherCompany: true })).toContain('another company')
})
