import { betterAuth } from 'better-auth'
import { haveIBeenPwned } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { Pool, neonConfig } from '@neondatabase/serverless'
import type { Pool as PgPool } from 'pg'
import ws from 'ws'

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL is required for authentication.')
}

neonConfig.webSocketConstructor = ws
const pool = new Pool({ connectionString })
const trustedOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

export const auth = betterAuth({
  // Neon exposes pg-compatible Pool behavior with a narrower Client.connect type.
  database: pool as unknown as PgPool,
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    // There is no sendResetPassword: nothing is emailed. The owner or HR creates reset links (lib/password-reset.ts).
    revokeSessionsOnPasswordReset: true,
  },
  session: {
    // Sessions are verified from a signed cookie for 5 minutes, so most requests skip the database round trips.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  plugins: [
    // Refuses passwords found in known leaks, such as "password". Only 5 characters of a hash leave the server.
    haveIBeenPwned({ customPasswordCompromisedMessage: 'This password is too common or has appeared in a data leak. Choose a different one.' }),
    tanstackStartCookies(),
  ],
})
