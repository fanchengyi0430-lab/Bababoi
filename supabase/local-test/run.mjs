// Checks the database SQL without touching the real Supabase project.
//
// Starts a throw-away in-memory Postgres (PGlite), gives it the few things Supabase provides
// (the anon / authenticated roles, the auth.users table, auth.uid()), applies every file in
// ../migrations in name order, then runs every file in ../tests.
//
// Each test file ends by raising an error that carries its summary (that is how it rolls its
// own data back), so "passed" here means: the error message says all checks passed.
//
// Usage, from this folder:   npm install   (once)   then   npm test

import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const testsDir = join(here, '..', 'tests');

const sqlFiles = (dir) =>
  readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));

const db = new PGlite();

// The parts of a Supabase project the migrations rely on.
await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin;
  grant usage on schema public to anon, authenticated, service_role;

  -- Mimic the most permissive Supabase default (everything in public granted to the API roles),
  -- so the tests prove the migrations lock things down themselves.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (
    id uuid primary key,
    instance_id uuid,
    aud text,
    role text,
    email text unique,
    raw_user_meta_data jsonb,
    created_at timestamptz default now()
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- File storage, as Supabase sets it up: a table of buckets, a table of files with row-level
  -- security switched on, and the helper that splits a file's path into its folders.
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    created_at timestamptz default now(),
    unique (bucket_id, name)
  );
  alter table storage.objects enable row level security;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
  create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
  declare
    parts text[];
  begin
    select string_to_array(name, '/') into parts;
    return parts[1 : array_length(parts, 1) - 1];
  end
  $$;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`);

let failed = false;

for (const { name, sql } of sqlFiles(migrationsDir)) {
  try {
    await db.exec(sql);
    console.log(`migration  ok      ${name}`);
  } catch (error) {
    console.log(`migration  FAILED  ${name}\n           ${error.message}`);
    process.exit(1);
  }
}

for (const { name, sql } of sqlFiles(testsDir)) {
  let message = 'finished without raising its summary (every test must end by raising one)';
  try {
    await db.exec(sql);
  } catch (error) {
    message = error.message;
  }
  const passed = /all \d+ checks passed/.test(message);
  failed ||= !passed;
  console.log(`test       ${passed ? 'ok    ' : 'FAILED'}  ${name}\n           ${message}`);
}

// Tests must clean up after themselves.
const leftovers = await db.query(`select count(*)::int as users from auth.users`);
if (leftovers.rows[0].users !== 0) {
  failed = true;
  console.log(`cleanup    FAILED  ${leftovers.rows[0].users} test user(s) were left behind`);
}

process.exit(failed ? 1 : 0);
