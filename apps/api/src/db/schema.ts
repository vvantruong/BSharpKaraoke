import { bigint, boolean, index, integer, jsonb, pgTable, real, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  role: text('role').notNull().default('user'),
  monthlyCredits: integer('monthly_credits').notNull().default(500),
  banned: boolean('banned').notNull().default(false),
  banReason: text('ban_reason'),
  banExpires: timestamp('ban_expires', { withTimezone: true }),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by'),
}, (t) => [index('session_user_id_idx').on(t.userId)])

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('account_user_id_idx').on(t.userId)])

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
})

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  artist: text('artist').notNull().default(''),
  slug: text('slug').notNull(),
  language: text('language').notNull().default('en'),
  templateId: text('template_id').notNull().default('cinematic'),
  lyricStyle: text('lyric_style').notNull().default('bounce-ball'),
  instructions: text('instructions').notNull().default(''),
  produced: boolean('produced').notNull().default(false),
  version: integer('version').notNull().default(0),
  doc: jsonb('doc'),
  filmJs: text('film_js').notNull().default(''),
  /** Goes up on every save, so an edit made from an old copy can be refused. */
  revision: integer('revision').notNull().default(0),
  /** This project's subfolder of the media folder. */
  mediaFolder: text('media_folder'),
  status: text('status').notNull().default('draft'),
  durationMs: integer('duration_ms').notNull().default(0),
  fps: integer('fps').notNull().default(24),
  width: integer('width').notNull().default(1920),
  height: integer('height').notNull().default(1080),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('projects_owner_id_idx').on(t.ownerId),
  uniqueIndex('projects_owner_slug_idx').on(t.ownerId, t.slug),
])

export const assets = pgTable('assets', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  relPath: text('rel_path').notNull(),
  mime: text('mime').notNull(),
  bytes: integer('bytes').notNull().default(0),
  durationMs: integer('duration_ms'),
  originalName: text('original_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('assets_project_id_idx').on(t.projectId)])

export const projectVersions = pgTable('project_versions', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  doc: jsonb('doc').notNull(),
  filmJs: text('film_js').notNull().default(''),
  templateId: text('template_id').notNull().default('cinematic'),
  lyricStyle: text('lyric_style').notNull().default('bounce-ball'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('project_versions_project_id_idx').on(t.projectId),
  uniqueIndex('project_versions_project_version_idx').on(t.projectId, t.version),
])

/** Other keys of a song. projectVersions above holds AI films, not these. */
export const songVersions = pgTable('song_versions', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  subtitle: text('subtitle').notNull(),
  audioAsset: text('audio_asset').references(() => assets.id, { onDelete: 'set null' }),
  vocalAsset: text('vocal_asset').references(() => assets.id, { onDelete: 'set null' }),
  /** The master's audio when this version's audio was added. */
  madeFor: text('made_for').notNull().default(''),
  lateBy: real('late_by').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('song_versions_project_id_idx').on(t.projectId)])

export const lyricDocs = pgTable('lyric_docs', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  source: text('source').notNull().default('pasted'),
  language: text('language').notNull().default('en'),
  lines: jsonb('lines').notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex('lyric_docs_project_id_idx').on(t.projectId)])

export const jobs = pgTable('jobs', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade' }),
  ownerId: text('owner_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  status: text('status').notNull().default('queued'),
  progress: real('progress').notNull().default(0),
  error: text('error'),
  resultPath: text('result_path'),
  creditsUsed: integer('credits_used').notNull().default(0),
  costTicks: bigint('cost_ticks', { mode: 'number' }).notNull().default(0),
  params: jsonb('params'),
  /** Started by an agent. The studio's own jobs go first. */
  agent: boolean('agent').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('jobs_project_id_idx').on(t.projectId),
  index('jobs_owner_id_idx').on(t.ownerId),
  index('jobs_status_idx').on(t.status),
])

export const creditLedger = pgTable('credit_ledger', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  projectId: text('project_id').references(() => projects.id, { onDelete: 'set null' }),
  jobId: text('job_id').references(() => jobs.id, { onDelete: 'set null' }),
  kind: text('kind').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens').notNull().default(0),
  outputTokens: integer('output_tokens').notNull().default(0),
  costTicks: bigint('cost_ticks', { mode: 'number' }).notNull().default(0),
  credits: integer('credits').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('credit_ledger_user_id_idx').on(t.userId),
  index('credit_ledger_project_id_idx').on(t.projectId),
  index('credit_ledger_job_id_idx').on(t.jobId),
  index('credit_ledger_user_created_idx').on(t.userId, t.createdAt),
])

/* Keys that let an agent work on one person's songs. Only a hash is kept. */
export const agentKeys = pgTable('agent_keys', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  hash: text('hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
}, (t) => [uniqueIndex('agent_keys_hash_idx').on(t.hash), index('agent_keys_user_id_idx').on(t.userId)])

/** Named styles a user can put on songs. The migration also makes names unique for each user, and allows one default. */
export const styleTemplates = pgTable('style_templates', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  style: jsonb('style').notNull(),
  logoFile: text('logo_file'),
  logoName: text('logo_name'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const schema = { user, session, account, verification, projects, assets, projectVersions, songVersions, lyricDocs, jobs, creditLedger, agentKeys, styleTemplates }
