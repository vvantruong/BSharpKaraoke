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
create table if not exists jobs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  owner_id text not null references "user"(id) on delete cascade,
  type text not null,
  status text not null default 'queued',
  progress real not null default 0,
  error text,
  result_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_project_id_idx on jobs(project_id);
create index if not exists jobs_owner_id_idx on jobs(owner_id);
create index if not exists jobs_status_idx on jobs(status);
`

const run = async () => {
  await pool.query(sql)
  await pool.end()
  console.log('Migrated bsharp_karaoke')
}

run().catch((error) => {
  console.error(error)
  process.exit(1)
})
