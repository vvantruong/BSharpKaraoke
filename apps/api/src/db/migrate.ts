import fs from 'node:fs/promises'
import path from 'node:path'
import { env } from '../env.js'
import { pool } from './client.js'

const sql = `
create table if not exists "user" (
  id text primary key,
  name text not null,
  email text not null unique,
  email_verified boolean not null default false,
  image text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  role text not null default 'user',
  monthly_credits integer not null default 500,
  banned boolean not null default false,
  ban_reason text,
  ban_expires timestamptz
);
create table if not exists session (
  id text primary key,
  expires_at timestamptz not null,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ip_address text,
  user_agent text,
  user_id text not null references "user"(id) on delete cascade,
  impersonated_by text
);
create index if not exists session_user_id_idx on session(user_id);
create table if not exists account (
  id text primary key,
  account_id text not null,
  provider_id text not null,
  user_id text not null references "user"(id) on delete cascade,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists account_user_id_idx on account(user_id);
create table if not exists verification (
  id text primary key,
  identifier text not null,
  value text not null,
  expires_at timestamptz not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table if not exists projects (
  id text primary key,
  owner_id text not null references "user"(id) on delete cascade,
  title text not null,
  artist text not null default '',
  slug text not null,
  language text not null default 'en',
  template_id text not null default 'cinematic',
  lyric_style text not null default 'bounce-ball',
  instructions text not null default '',
  produced boolean not null default false,
  version integer not null default 0,
  doc jsonb,
  film_js text not null default '',
  status text not null default 'draft',
  duration_ms integer not null default 0,
  fps integer not null default 24,
  width integer not null default 1920,
  height integer not null default 1080,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_owner_id_idx on projects(owner_id);
create unique index if not exists projects_owner_slug_idx on projects(owner_id, slug);
create table if not exists assets (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  kind text not null,
  rel_path text not null,
  mime text not null,
  bytes integer not null default 0,
  duration_ms integer,
  original_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists assets_project_id_idx on assets(project_id);
create table if not exists lyric_docs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  source text not null default 'pasted',
  language text not null default 'en',
  lines jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
create unique index if not exists lyric_docs_project_id_idx on lyric_docs(project_id);
create table if not exists project_versions (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  version integer not null,
  doc jsonb not null,
  film_js text not null default '',
  template_id text not null default 'cinematic',
  lyric_style text not null default 'bounce-ball',
  created_at timestamptz not null default now()
);
create index if not exists project_versions_project_id_idx on project_versions(project_id);
create unique index if not exists project_versions_project_version_idx on project_versions(project_id, version);
create table if not exists jobs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  owner_id text not null references "user"(id) on delete cascade,
  type text not null,
  status text not null default 'queued',
  progress real not null default 0,
  error text,
  result_path text,
  credits_used integer not null default 0,
  cost_ticks bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_project_id_idx on jobs(project_id);
create index if not exists jobs_owner_id_idx on jobs(owner_id);
create index if not exists jobs_status_idx on jobs(status);
create table if not exists credit_ledger (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  project_id text references projects(id) on delete set null,
  job_id text references jobs(id) on delete set null,
  kind text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_ticks bigint not null default 0,
  credits integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists credit_ledger_user_id_idx on credit_ledger(user_id);
create index if not exists credit_ledger_project_id_idx on credit_ledger(project_id);
create index if not exists credit_ledger_job_id_idx on credit_ledger(job_id);
create index if not exists credit_ledger_user_created_idx on credit_ledger(user_id, created_at);
alter table "user" add column if not exists monthly_credits integer not null default 500;
alter table projects add column if not exists template_id text not null default 'cinematic';
alter table projects add column if not exists lyric_style text not null default 'bounce-ball';
alter table projects add column if not exists instructions text not null default '';
alter table projects add column if not exists produced boolean not null default false;
alter table projects add column if not exists version integer not null default 0;
alter table projects add column if not exists doc jsonb;
alter table projects add column if not exists film_js text not null default '';
alter table jobs add column if not exists credits_used integer not null default 0;
alter table jobs add column if not exists cost_ticks bigint not null default 0;
alter table projects add column if not exists revision integer not null default 0;
alter table projects add column if not exists media_folder text;
alter table jobs add column if not exists params jsonb;
alter table jobs add column if not exists agent boolean not null default false;
create table if not exists agent_keys (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  name text not null,
  hash text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create unique index if not exists agent_keys_hash_idx on agent_keys(hash);
create index if not exists agent_keys_user_id_idx on agent_keys(user_id);
create table if not exists song_versions (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  subtitle text not null,
  audio_asset text references assets(id) on delete set null,
  vocal_asset text references assets(id) on delete set null,
  made_for text not null default '',
  late_by real not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists song_versions_project_id_idx on song_versions(project_id);
create table if not exists song_defaults (
  user_id text primary key references "user"(id) on delete cascade,
  style jsonb not null,
  logo_file text,
  logo_name text,
  updated_at timestamptz not null default now()
);
create table if not exists style_templates (
  id text primary key,
  user_id text not null references "user"(id) on delete cascade,
  name text not null,
  style jsonb not null,
  logo_file text,
  logo_name text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists style_templates_user_name_idx on style_templates(user_id, lower(name));
create unique index if not exists style_templates_user_default_idx on style_templates(user_id) where is_default;
-- There used to be one saved style per account. It becomes the first template, and song_defaults stays empty.
with moved as (delete from song_defaults returning *)
insert into style_templates (id, user_id, name, style, logo_file, logo_name, is_default, created_at, updated_at)
select gen_random_uuid()::text, user_id, 'My style', style, logo_file, logo_name, true, updated_at, updated_at from moved;
`

const backfillProjectDocs = async () => {
  const rows = await pool.query<{ id: string; owner_id: string }>('select id, owner_id from projects where doc is null')
  for (const row of rows.rows) {
    const dir = path.join(env.dataDir, 'users', row.owner_id, 'projects', row.id)
    try {
      const doc = JSON.parse(await fs.readFile(path.join(dir, 'project.json'), 'utf8')) as { version?: number }
      const filmJs = await fs.readFile(path.join(dir, 'film.js'), 'utf8').catch(() => '')
      await pool.query(
        'update projects set doc = $1::jsonb, version = $2, film_js = $3, updated_at = now() where id = $4',
        [JSON.stringify(doc), Number(doc.version || 0), filmJs, row.id],
      )
    } catch {
      // Existing projects without a disk document are filled on the next read.
    }
  }
}

const run = async () => {
  await pool.query(sql)
  await backfillProjectDocs()
  await pool.end()
  console.log('Migrated bsharp_karaoke')
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
