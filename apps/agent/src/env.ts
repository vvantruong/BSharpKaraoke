import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

dotenv.config({ path: path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), '.env') })

const port = Number(process.env.AGENT_PORT || 4100)

export const env = {
  port,
  apiUrl: `http://127.0.0.1:${process.env.PORT || 4000}`,
  /** The address agents reach this service at. File links are built from it. */
  publicUrl: (process.env.AGENT_PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, ''),
}
