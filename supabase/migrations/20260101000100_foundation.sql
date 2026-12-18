-- AJIX CRM — 0100 Foundation: extensions, private schema, enums, shared helpers.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Enumerations -------------------------------------------------------------

create type public.org_status as enum ('active', 'suspended', 'archived', 'offboarding');
create type public.subscription_status as enum ('trialing', 'active', 'grace', 'suspended', 'expired', 'cancelled');
create type public.record_scope as enum ('own', 'team', 'all');
create type public.membership_status as enum ('invited', 'active', 'deactivated');
create type public.module_category as enum ('system', 'base', 'optional');

-- Generic trigger: maintain updated_at -------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Normalisers used for duplicate detection --------------------------------

create or replace function private.normalize_email(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(btrim(value)), '')
$$;

create or replace function private.normalize_phone(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(coalesce(value, ''), '[^0-9]', '', 'g'), '')
$$;

-- Transaction-local guard used by state-machine triggers. Only SECURITY
-- DEFINER business functions set this flag, so direct table updates that
-- try to skip a workflow are rejected.
create or replace function private.allow_workflow(flag text)
returns void
language sql
set search_path = ''
as $$
  select set_config('ajix.workflow.' || flag, 'on', true)
$$;

create or replace function private.end_workflow(flag text)
returns void
language sql
set search_path = ''
as $$
  select set_config('ajix.workflow.' || flag, 'off', true)
$$;

create or replace function private.workflow_allowed(flag text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('ajix.workflow.' || flag, true), '') = 'on'
$$;

-- Token helper (returns hex string)
create or replace function private.random_token(bytes int default 32)
returns text
language sql
volatile
set search_path = ''
as $$
  select encode(extensions.gen_random_bytes(bytes), 'hex')
$$;

create or replace function private.sha256_hex(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(value, 'sha256'), 'hex')
$$;
