import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin } from 'better-auth/plugins'
import { db } from './db/client.js'
import { schema } from './db/schema.js'
import { env } from './env.js'

export const auth = betterAuth({
  secret: env.authSecret,
  baseURL: env.publicUrl,
  trustedOrigins: [env.clientOrigin, env.publicUrl, 'http://localhost:4000'],
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    sendResetPassword: async ({ user, url }) => {
      console.log(`[auth] Password reset for ${user.email}: ${url}`)
    },
  },
  plugins: [admin({ defaultRole: 'user', adminRoles: ['admin'] })],
})
