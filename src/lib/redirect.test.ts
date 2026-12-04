import { expect, test } from 'bun:test'
import { safeRedirect } from './redirect'

test('keeps in-app paths with their query and hash', () => {
  expect(safeRedirect('/dashboard/me')).toBe('/dashboard/me')
  expect(safeRedirect('/dashboard/me?month=2026-11#history')).toBe('/dashboard/me?month=2026-11#history')
})

test('refuses other sites and sign-in loops', () => {
  for (const value of [undefined, '', 'https://evil.test', '//evil.test', '/\\evil.test', '/\t/evil.test', '/..//evil.test', 'javascript:alert(1)', '/login?redirectTo=%2Fdashboard', '/signup'])
    expect(safeRedirect(value)).toBe('/dashboard')
})
