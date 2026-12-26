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
  /** The owner's own files, one subfolder per project. */
  mediaDir: path.resolve(root, process.env.MEDIA_DIR || 'media'),
  /** Also keep each project's uploads, stems and exports in its media subfolder, for example on an external drive. */
  assetsInMedia: process.env.ASSETS_IN_MEDIA === 'true',
  authSecret: required('AUTH_SECRET'),
  publicUrl: process.env.PUBLIC_URL || 'http://localhost:5173',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  adminEmail: process.env.ADMIN_EMAIL || 'admin@bsharp.local',
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMeNow1!',
  testUserName: process.env.TEST_USER_NAME || 'Test User',
  testUserEmail: process.env.TEST_USER_EMAIL || 'user@bsharp.local',
  testUserPassword: process.env.TEST_USER_PASSWORD || 'ChangeMeNow1!',
  runtimeDir: path.join(root, 'packages/karaoke-runtime'),
  xaiApiKey: process.env.XAI_API_KEY || '',
  grokModel: process.env.GROK_MODEL || 'grok-4.7',
  defaultMonthlyCredits: Number(process.env.DEFAULT_MONTHLY_CREDITS || 500),
  creditUsd: Number(process.env.CREDIT_USD || 0.01),
}
