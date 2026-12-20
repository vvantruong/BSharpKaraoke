import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
dotenv.config({ path: path.join(root, '.env') })

const required = (key: string) => {
  const value = process.env[key]
  if (!value) throw new Error(`Missing env ${key}`)
  return value
}

export const env = {
  root,
  port: Number(process.env.PORT || 4000),
  databaseUrl: required('DATABASE_URL'),
  dataDir: process.env.DATA_DIR || path.join(root, 'data'),
  authSecret: required('AUTH_SECRET'),
  publicUrl: process.env.PUBLIC_URL || 'http://localhost:5173',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@bsharp.local',
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMeNow1!',
  testUserName: process.env.TEST_USER_NAME || 'Test User',
  testUserEmail: process.env.TEST_USER_EMAIL || 'user@bsharp.local',
  testUserPassword: process.env.TEST_USER_PASSWORD || 'ChangeMeNow1!',
  runtimeDir: path.join(root, 'packages/karaoke-runtime'),
}
