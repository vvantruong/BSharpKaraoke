import { eq } from 'drizzle-orm'
import { auth } from '../auth.js'
import { db, pool } from './client.js'
import { user } from './schema.js'
import { env } from '../env.js'

const run = async () => {
  const existing = await db.select().from(user).where(eq(user.email, env.adminEmail)).limit(1)
  if (!existing.length) {
    await auth.api.signUpEmail({
      body: {
        name: 'BSharp Admin',
        email: env.adminEmail,
        password: env.adminPassword,
      },
    })
  }
  await db.update(user).set({ role: 'admin', banned: false, monthlyCredits: env.defaultMonthlyCredits }).where(eq(user.email, env.adminEmail))

  const existingUser = await db.select().from(user).where(eq(user.email, env.testUserEmail)).limit(1)
  if (!existingUser.length) {
    await auth.api.signUpEmail({
      body: {
        name: env.testUserName,
        email: env.testUserEmail,
        password: env.testUserPassword,
      },
    })
  }
  await db.update(user).set({ role: 'user', banned: false, monthlyCredits: env.defaultMonthlyCredits }).where(eq(user.email, env.testUserEmail))
  await pool.end()
  console.log(`Admin ready: ${env.adminEmail}`)
  console.log(`Test user ready: ${env.testUserEmail}`)
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
