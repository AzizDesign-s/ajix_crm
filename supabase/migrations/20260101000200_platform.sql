-- AJIX CRM — 0200 Platform: profiles, platform staff, modules, packages,
-- organizations, subscriptions, billing, support, announcements, audit, jobs.

-- Profiles -----------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email extensions.citext not null,
  full_name text,
  phone text,
  avatar_path text,
  locale text not null default 'en' check (locale in ('en', 'ar')),
  timezone text not null default 'Asia/Dubai',
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Platform staff, roles and permissions -------------------------------------

create table public.platform_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger platform_roles_updated_at before update on public.platform_roles
  for each row execute function private.set_updated_at();

create table public.platform_permissions (
  key text primary key,
  category text not null,
  description text not null
);

create table public.platform_role_permissions (
  role_id uuid not null references public.platform_roles (id) on delete cascade,
  permission_key text not null references public.platform_permissions (key) on delete cascade,
  primary key (role_id, permission_key)
);

create table public.platform_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role_id uuid not null references public.platform_roles (id),
  status text not null default 'active' check (status in ('invited', 'active', 'deactivated')),
  mfa_required boolean not null default true,
  invited_by uuid references auth.users (id),
  last_seen_at timestamptz,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger platform_users_updated_at before update on public.platform_users
  for each row execute function private.set_updated_at();

-- Module registry ----------------------------------------------------------

create table public.modules (
  key text primary key,
  name text not null,
  name_ar text,
  description text,
  category public.module_category not null,
  sort_order int not null default 0,
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger modules_updated_at before update on public.modules
  for each row execute function private.set_updated_at();

create table public.module_dependencies (
  module_key text not null references public.modules (key) on delete cascade,
  depends_on text not null references public.modules (key) on delete cascade,
  primary key (module_key, depends_on),
  check (module_key <> depends_on)
);

-- Packages (versioned) -----------------------------------------------------

create table public.packages (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9-]+$'),
  name text not null,
  tier text not null check (tier in ('starter', 'professional', 'enterprise', 'custom')),
  description text,
  is_available boolean not null default true,
  current_version_id uuid,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger packages_updated_at before update on public.packages
  for each row execute function private.set_updated_at();

create table public.package_versions (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.packages (id) on delete cascade,
  version int not null check (version > 0),
  currency char(3) not null default 'AED',
  monthly_price numeric(14, 2) check (monthly_price >= 0),
  annual_price numeric(14, 2) check (annual_price >= 0),
  user_limit int check (user_limit > 0),
  storage_limit_mb int check (storage_limit_mb > 0),
  trial_days int not null default 14 check (trial_days between 0 and 365),
  feature_limits jsonb not null default '{}'::jsonb,
  notes text,
  is_published boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (package_id, version)
);

alter table public.packages
  add constraint packages_current_version_fk
  foreign key (current_version_id) references public.package_versions (id) on delete set null;

create table public.package_version_modules (
  package_version_id uuid not null references public.package_versions (id) on delete cascade,
  module_key text not null references public.modules (key),
  inclusion text not null check (inclusion in ('included', 'optional')),
  primary key (package_version_id, module_key)
);

-- Published package versions are agreements: they can never change.
create or replace function private.guard_published_package_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.is_published and (
      new.monthly_price is distinct from old.monthly_price or
      new.annual_price is distinct from old.annual_price or
      new.user_limit is distinct from old.user_limit or
      new.storage_limit_mb is distinct from old.storage_limit_mb or
      new.trial_days is distinct from old.trial_days or
      new.feature_limits is distinct from old.feature_limits or
      new.currency is distinct from old.currency or
      new.is_published is distinct from old.is_published
    ) then
      raise exception 'Published package versions are immutable. Create a new version instead.' using errcode = 'P0001';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.is_published then
      raise exception 'Published package versions cannot be deleted.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  return new;
end;
$$;
create trigger package_versions_guard before update or delete on public.package_versions
  for each row execute function private.guard_published_package_version();

create or replace function private.guard_published_package_modules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := coalesce(new.package_version_id, old.package_version_id);
begin
  if exists (select 1 from public.package_versions pv where pv.id = v_id and pv.is_published) then
    raise exception 'Modules of a published package version cannot change.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger package_version_modules_guard before insert or update or delete on public.package_version_modules
  for each row execute function private.guard_published_package_modules();

-- Organizations ------------------------------------------------------------

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 160),
  slug extensions.citext not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  industry text,
  status public.org_status not null default 'active',
  owner_user_id uuid references auth.users (id),
  contact_name text,
  contact_email extensions.citext,
  contact_phone text,
  website text,
  country char(2) not null default 'AE',
  city text,
  address text,
  tax_registration_number text,
  timezone text not null default 'Asia/Dubai',
  currency char(3) not null default 'AED',
  default_locale text not null default 'en' check (default_locale in ('en', 'ar')),
  branding jsonb not null default '{}'::jsonb,
  storage_used_bytes bigint not null default 0 check (storage_used_bytes >= 0),
  suspended_at timestamptz,
  suspension_reason text,
  archived_at timestamptz,
  offboarding_requested_at timestamptz,
  data_retention_until date,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index organizations_status_idx on public.organizations (status);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();

create table public.organization_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  business_hours jsonb not null default '{"days":[0,1,2,3,4],"start":"09:00","end":"18:00"}'::jsonb,
  fiscal_year_start_month int not null default 1 check (fiscal_year_start_month between 1 and 12),
  date_format text not null default 'dd/MM/yyyy',
  number_locale text not null default 'en-AE',
  tax_settings jsonb not null default '{"vat_enabled":true,"default_rate":5,"tax_label":"VAT","prices_include_tax":false}'::jsonb,
  lead_settings jsonb not null default '{"duplicate_check":true,"default_priority":"medium"}'::jsonb,
  quotation_settings jsonb not null default '{"approval_required":true,"validity_days":30,"prefix":"QT","default_terms":""}'::jsonb,
  notification_settings jsonb not null default '{}'::jsonb,
  data_settings jsonb not null default '{"export_requires_permission":true,"retention_days_after_offboarding":90}'::jsonb,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);
create trigger organization_settings_updated_at before update on public.organization_settings
  for each row execute function private.set_updated_at();

-- Subscriptions and entitlements ------------------------------------------

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  package_version_id uuid not null references public.package_versions (id),
  status public.subscription_status not null,
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'annual', 'custom')),
  price numeric(14, 2) not null default 0 check (price >= 0),
  currency char(3) not null default 'AED',
  user_limit int check (user_limit > 0),
  storage_limit_mb int check (storage_limit_mb > 0),
  feature_limits jsonb not null default '{}'::jsonb,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  grace_period_days int not null default 7 check (grace_period_days between 0 and 90),
  grace_ends_at timestamptz,
  suspended_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  scheduled_change jsonb,
  notes text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index subscriptions_one_current_idx on public.subscriptions (organization_id)
  where status in ('trialing', 'active', 'grace', 'suspended');
create index subscriptions_period_end_idx on public.subscriptions (current_period_end);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

create table public.subscription_history (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid references public.subscriptions (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event text not null,
  from_status public.subscription_status,
  to_status public.subscription_status,
  details jsonb not null default '{}'::jsonb,
  actor_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index subscription_history_org_idx on public.subscription_history (organization_id, created_at desc);

create table public.organization_module_entitlements (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  module_key text not null references public.modules (key),
  grant_type text not null check (grant_type in ('grant', 'revoke')),
  reason text,
  expires_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (organization_id, module_key)
);

create table public.organization_module_activations (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  module_key text not null references public.modules (key),
  is_active boolean not null default true,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now(),
  primary key (organization_id, module_key)
);

create table public.module_activation_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  module_key text not null references public.modules (key),
  action text not null check (action in ('activated', 'deactivated', 'entitlement_granted', 'entitlement_revoked', 'entitlement_cleared')),
  actor_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index module_activation_history_org_idx on public.module_activation_history (organization_id, created_at desc);

create table public.feature_flags (
  key text primary key check (key ~ '^[a-z0-9_.-]+$'),
  description text,
  is_enabled boolean not null default false,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

create table public.organization_feature_flags (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  flag_key text not null references public.feature_flags (key) on delete cascade,
  is_enabled boolean not null,
  primary key (organization_id, flag_key)
);

create table public.usage_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  metric text not null,
  value numeric not null,
  recorded_at timestamptz not null default now()
);
create index usage_records_org_metric_idx on public.usage_records (organization_id, metric, recorded_at desc);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now()
);

-- Billing (manual) ---------------------------------------------------------

create table public.billing_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  subscription_id uuid references public.subscriptions (id) on delete set null,
  invoice_number text not null unique,
  status text not null default 'draft' check (status in ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'void')),
  currency char(3) not null default 'AED',
  issue_date date not null default current_date,
  due_date date not null default (current_date + 14),
  subtotal numeric(14, 2) not null default 0,
  discount_total numeric(14, 2) not null default 0,
  tax_total numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  amount_paid numeric(14, 2) not null default 0,
  credit_total numeric(14, 2) not null default 0,
  balance_due numeric(14, 2) generated always as (total - amount_paid - credit_total) stored,
  notes text,
  issued_at timestamptz,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date >= issue_date)
);
create index billing_invoices_org_idx on public.billing_invoices (organization_id, issue_date desc);
create index billing_invoices_status_idx on public.billing_invoices (status, due_date);
create trigger billing_invoices_updated_at before update on public.billing_invoices
  for each row execute function private.set_updated_at();

create table public.billing_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.billing_invoices (id) on delete cascade,
  description text not null,
  quantity numeric(12, 3) not null default 1 check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  discount_amount numeric(14, 2) not null default 0 check (discount_amount >= 0),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  line_subtotal numeric(14, 2) not null default 0,
  line_tax numeric(14, 2) not null default 0,
  line_total numeric(14, 2) not null default 0,
  sort_order int not null default 0
);
create index billing_invoice_items_invoice_idx on public.billing_invoice_items (invoice_id, sort_order);

create table public.billing_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.billing_invoices (id) on delete restrict,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  method text not null check (method in ('bank_transfer', 'card', 'cash', 'cheque', 'other')),
  reference text,
  paid_on date not null default current_date,
  notes text,
  recorded_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index billing_payments_invoice_idx on public.billing_payments (invoice_id);
create index billing_payments_paid_on_idx on public.billing_payments (paid_on);

create table public.billing_credit_adjustments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.billing_invoices (id) on delete restrict,
  organization_id uuid not null references public.organizations (id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

-- Support ------------------------------------------------------------------

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  organization_id uuid references public.organizations (id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 200),
  category text not null default 'general' check (category in ('general', 'billing', 'technical', 'account', 'feature_request', 'bug')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed')),
  assigned_to uuid references auth.users (id),
  created_by uuid references auth.users (id),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets (status, priority);
create index support_tickets_org_idx on public.support_tickets (organization_id);
create trigger support_tickets_updated_at before update on public.support_tickets
  for each row execute function private.set_updated_at();

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references auth.users (id),
  body text not null check (char_length(body) between 1 and 10000),
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

create table public.support_access_grants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  ticket_id uuid references public.support_tickets (id) on delete set null,
  requested_by uuid not null references auth.users (id),
  reason text not null check (char_length(reason) between 10 and 1000),
  module_scope text[] not null check (cardinality(module_scope) > 0),
  duration_hours int not null check (duration_hours between 1 and 72),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'revoked', 'expired')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'approved' or (starts_at is not null and expires_at is not null and expires_at > starts_at))
);
create index support_access_grants_lookup_idx on public.support_access_grants (organization_id, requested_by, status, expires_at);

-- Announcements and notifications -----------------------------------------

create table public.platform_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  kind text not null default 'general' check (kind in ('general', 'maintenance', 'subscription', 'feature')),
  audience text not null default 'global' check (audience in ('global', 'organization')),
  organization_id uuid references public.organizations (id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_published boolean not null default false,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  check (audience = 'global' or organization_id is not null),
  check (ends_at is null or ends_at > starts_at)
);

create table public.notification_templates (
  key text not null,
  locale text not null default 'en' check (locale in ('en', 'ar')),
  channel text not null default 'email' check (channel in ('email', 'in_app')),
  subject text not null,
  body text not null,
  updated_by uuid references auth.users (id),
  updated_at timestamptz not null default now(),
  primary key (key, locale, channel)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- Audit (append-only) ------------------------------------------------------

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('platform', 'organization')),
  organization_id uuid references public.organizations (id) on delete set null,
  actor_id uuid,
  actor_type text not null default 'user' check (actor_type in ('user', 'platform', 'support', 'system', 'integration')),
  action text not null,
  entity_type text,
  entity_id uuid,
  summary text,
  changes jsonb,
  request_id text,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_action_idx on public.audit_logs (action, created_at desc);
create index audit_logs_scope_idx on public.audit_logs (scope, created_at desc);

create or replace function private.prevent_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Organization purge (offboarding) detaches audit rows; nothing else may change them.
  if tg_op = 'UPDATE' and private.workflow_allowed('purge')
     and new.organization_id is null and old.organization_id is not null
     and (to_jsonb(new) - 'organization_id') = (to_jsonb(old) - 'organization_id') then
    return new;
  end if;
  raise exception 'Audit records are append-only.' using errcode = 'P0001';
end;
$$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function private.prevent_audit_mutation();

create or replace function private.log_audit(
  p_scope text,
  p_org uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_summary text default null,
  p_changes jsonb default null,
  p_actor_type text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (scope, organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, changes, request_id)
  values (
    p_scope,
    p_org,
    auth.uid(),
    coalesce(p_actor_type, case when auth.uid() is null then 'system' else 'user' end),
    p_action,
    p_entity_type,
    p_entity_id,
    p_summary,
    p_changes,
    nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-request-id'
  );
end;
$$;

-- Background jobs, webhooks, rate limiting --------------------------------

create table public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'dead')),
  attempts int not null default 0,
  max_attempts int not null default 5 check (max_attempts between 1 and 20),
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  locked_by text,
  last_error text,
  idempotency_key text unique,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index background_jobs_ready_idx on public.background_jobs (status, run_at) where status in ('queued', 'failed');
create trigger background_jobs_updated_at before update on public.background_jobs
  for each row execute function private.set_updated_at();

create table public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  organization_id uuid references public.organizations (id) on delete set null,
  signature_valid boolean not null,
  status text not null default 'received' check (status in ('received', 'processed', 'failed', 'ignored', 'duplicate', 'rejected')),
  payload jsonb not null default '{}'::jsonb,
  error text,
  attempts int not null default 0,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);
create index webhook_events_status_idx on public.webhook_events (provider, status, received_at desc);

create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

create or replace function public.hit_rate_limit(p_bucket text, p_window_seconds int, p_max int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits int;
begin
  insert into public.rate_limits (bucket, window_start, hits)
  values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.hit_rate_limit(text, int, int) to service_role;

-- Document numbering -------------------------------------------------------

create table public.document_sequences (
  scope_key text not null,
  kind text not null,
  year int not null,
  last_value int not null default 0,
  primary key (scope_key, kind, year)
);

create or replace function private.next_document_number(p_scope_key text, p_kind text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_year int := extract(year from now())::int;
  v_value int;
begin
  insert into public.document_sequences (scope_key, kind, year, last_value)
  values (p_scope_key, p_kind, v_year, 1)
  on conflict (scope_key, kind, year) do update set last_value = public.document_sequences.last_value + 1
  returning last_value into v_value;
  return p_prefix || '-' || v_year || '-' || lpad(v_value::text, 5, '0');
end;
$$;
