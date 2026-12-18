-- AJIX CRM — 0400 Customer CRM entities. Every tenant-owned table carries
-- organization_id and exposes UNIQUE (organization_id, id) so that child
-- tables reference parents with composite, tenant-aware foreign keys.

-- Lead configuration -------------------------------------------------------

create table public.lead_statuses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  name_ar text,
  category text not null check (category in ('open', 'qualified', 'unqualified', 'converted')),
  color text not null default 'slate',
  sort_order int not null default 0,
  is_default boolean not null default false,
  is_system boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, key),
  unique (organization_id, id)
);
create unique index lead_statuses_one_default_idx on public.lead_statuses (organization_id) where is_default;

create table public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]+$'),
  name text not null,
  name_ar text,
  is_system boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (organization_id, key),
  unique (organization_id, id)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  channel text not null default 'other' check (channel in ('meta', 'google', 'email', 'website', 'event', 'referral', 'other')),
  status text not null default 'active' check (status in ('draft', 'active', 'paused', 'completed')),
  budget numeric(14, 2) check (budget >= 0),
  currency char(3) not null default 'AED',
  starts_on date,
  ends_on date,
  utm_campaign text,
  external_ref text,
  owner_id uuid references auth.users (id),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create trigger campaigns_updated_at before update on public.campaigns
  for each row execute function private.set_updated_at();

-- Companies ----------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  legal_name text,
  industry text,
  website text,
  email extensions.citext,
  phone text,
  size_range text check (size_range in ('1-10', '11-50', '51-200', '201-500', '501-1000', '1000+')),
  segment text,
  annual_revenue numeric(16, 2),
  tax_registration_number text,
  addresses jsonb not null default '[]'::jsonb,
  description text,
  owner_id uuid references auth.users (id),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id)
);
create index companies_org_name_idx on public.companies (organization_id, name) where deleted_at is null;
create index companies_owner_idx on public.companies (organization_id, owner_id);
create index companies_name_trgm_idx on public.companies using gin (name extensions.gin_trgm_ops);
create trigger companies_updated_at before update on public.companies
  for each row execute function private.set_updated_at();

-- Contacts -----------------------------------------------------------------

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text,
  full_name text generated always as (btrim(first_name || ' ' || coalesce(last_name, ''))) stored,
  email extensions.citext,
  email_normalized text generated always as (private.normalize_email(email::text)) stored,
  emails jsonb not null default '[]'::jsonb check (jsonb_typeof(emails) = 'array'),
  phone text,
  phone_normalized text generated always as (private.normalize_phone(phone)) stored,
  phones jsonb not null default '[]'::jsonb check (jsonb_typeof(phones) = 'array'),
  whatsapp text,
  job_title text,
  department text,
  company_id uuid,
  preferred_channel text check (preferred_channel in ('email', 'phone', 'whatsapp', 'none')),
  do_not_contact boolean not null default false,
  address jsonb not null default '{}'::jsonb,
  source_lead_id uuid,
  owner_id uuid references auth.users (id),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete set null (company_id)
);
create index contacts_org_name_idx on public.contacts (organization_id, full_name) where deleted_at is null;
create index contacts_email_idx on public.contacts (organization_id, email_normalized);
create index contacts_phone_idx on public.contacts (organization_id, phone_normalized);
create index contacts_company_idx on public.contacts (organization_id, company_id);
create index contacts_owner_idx on public.contacts (organization_id, owner_id);
create index contacts_name_trgm_idx on public.contacts using gin (full_name extensions.gin_trgm_ops);
create trigger contacts_updated_at before update on public.contacts
  for each row execute function private.set_updated_at();

-- Leads --------------------------------------------------------------------

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 100),
  last_name text,
  full_name text generated always as (btrim(first_name || ' ' || coalesce(last_name, ''))) stored,
  email extensions.citext,
  email_normalized text generated always as (private.normalize_email(email::text)) stored,
  phone text,
  phone_normalized text generated always as (private.normalize_phone(phone)) stored,
  whatsapp text,
  company_name text,
  job_title text,
  website text,
  status_id uuid not null,
  source_id uuid,
  campaign_id uuid,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  score int not null default 0 check (score between 0 and 100),
  estimated_value numeric(14, 2) check (estimated_value >= 0),
  currency char(3) not null default 'AED',
  country text,
  city text,
  address text,
  description text,
  utm jsonb not null default '{}'::jsonb,
  external_source text,
  external_ref text,
  next_follow_up_at timestamptz,
  last_contacted_at timestamptz,
  qualified_at timestamptz,
  disqualified_reason text,
  converted_at timestamptz,
  archived_at timestamptz,
  owner_id uuid references auth.users (id),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, external_source, external_ref),
  foreign key (organization_id, status_id) references public.lead_statuses (organization_id, id),
  foreign key (organization_id, source_id) references public.lead_sources (organization_id, id) on delete set null (source_id),
  foreign key (organization_id, campaign_id) references public.campaigns (organization_id, id) on delete set null (campaign_id)
);
create index leads_org_created_idx on public.leads (organization_id, created_at desc) where deleted_at is null;
create index leads_org_status_idx on public.leads (organization_id, status_id) where deleted_at is null;
create index leads_owner_idx on public.leads (organization_id, owner_id);
create index leads_source_idx on public.leads (organization_id, source_id);
create index leads_email_idx on public.leads (organization_id, email_normalized);
create index leads_phone_idx on public.leads (organization_id, phone_normalized);
create index leads_follow_up_idx on public.leads (organization_id, next_follow_up_at) where next_follow_up_at is not null;
create index leads_name_trgm_idx on public.leads using gin (full_name extensions.gin_trgm_ops);
create trigger leads_updated_at before update on public.leads
  for each row execute function private.set_updated_at();

alter table public.contacts
  add constraint contacts_source_lead_fk foreign key (organization_id, source_lead_id)
  references public.leads (organization_id, id) on delete set null (source_lead_id);

-- Pipelines and deals ------------------------------------------------------

create table public.pipelines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  sort_order int not null default 0,
  archived_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);
create unique index pipelines_one_default_idx on public.pipelines (organization_id) where is_default;
create trigger pipelines_updated_at before update on public.pipelines
  for each row execute function private.set_updated_at();

create table public.pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  pipeline_id uuid not null,
  name text not null,
  name_ar text,
  kind text not null default 'open' check (kind in ('open', 'won', 'lost')),
  probability int not null default 0 check (probability between 0 and 100),
  sort_order int not null default 0,
  color text not null default 'indigo',
  required_fields text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (pipeline_id, id),
  foreign key (organization_id, pipeline_id) references public.pipelines (organization_id, id) on delete cascade
);
create index pipeline_stages_pipeline_idx on public.pipeline_stages (pipeline_id, sort_order);

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  pipeline_id uuid not null,
  stage_id uuid not null,
  status text not null default 'open' check (status in ('open', 'won', 'lost')),
  value numeric(14, 2) not null default 0 check (value >= 0),
  currency char(3) not null default 'AED',
  probability int check (probability between 0 and 100),
  expected_close_date date,
  contact_id uuid,
  company_id uuid,
  lead_id uuid,
  description text,
  won_at timestamptz,
  lost_at timestamptz,
  lost_reason text,
  lost_reason_notes text,
  stage_entered_at timestamptz not null default now(),
  owner_id uuid references auth.users (id),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, pipeline_id) references public.pipelines (organization_id, id),
  foreign key (pipeline_id, stage_id) references public.pipeline_stages (pipeline_id, id),
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id) on delete set null (contact_id),
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete set null (company_id),
  foreign key (organization_id, lead_id) references public.leads (organization_id, id) on delete set null (lead_id),
  check (status <> 'lost' or lost_reason is not null)
);
create index deals_org_stage_idx on public.deals (organization_id, pipeline_id, stage_id) where deleted_at is null;
create index deals_owner_idx on public.deals (organization_id, owner_id);
create index deals_contact_idx on public.deals (organization_id, contact_id);
create index deals_company_idx on public.deals (organization_id, company_id);
create index deals_close_idx on public.deals (organization_id, expected_close_date);
create index deals_status_idx on public.deals (organization_id, status, won_at, lost_at);
create trigger deals_updated_at before update on public.deals
  for each row execute function private.set_updated_at();

create table public.deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  deal_id uuid not null,
  from_stage_id uuid,
  to_stage_id uuid not null,
  from_status text,
  to_status text not null,
  seconds_in_previous_stage bigint,
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now(),
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete cascade
);
create index deal_stage_history_deal_idx on public.deal_stage_history (deal_id, changed_at);
create index deal_stage_history_org_idx on public.deal_stage_history (organization_id, changed_at);

-- Products and services ----------------------------------------------------

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  item_type text not null default 'product' check (item_type in ('product', 'service')),
  name text not null check (char_length(name) between 1 and 200),
  sku text,
  description text,
  category_id uuid,
  unit_price numeric(14, 2) not null default 0 check (unit_price >= 0),
  currency char(3) not null default 'AED',
  tax_rate numeric(5, 2) not null default 5 check (tax_rate between 0 and 100),
  tax_category text not null default 'standard' check (tax_category in ('standard', 'zero_rated', 'exempt', 'out_of_scope')),
  unit text not null default 'unit',
  max_discount_percent numeric(5, 2) check (max_discount_percent between 0 and 100),
  status text not null default 'active' check (status in ('active', 'inactive')),
  owner_id uuid references auth.users (id),
  custom_fields jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, sku),
  foreign key (organization_id, category_id) references public.product_categories (organization_id, id) on delete set null (category_id)
);
create index products_org_idx on public.products (organization_id, status, name);
create trigger products_updated_at before update on public.products
  for each row execute function private.set_updated_at();

create table public.deal_products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  deal_id uuid not null,
  product_id uuid,
  name text not null,
  quantity numeric(14, 3) not null default 1 check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  line_total numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references public.products (organization_id, id) on delete set null (product_id)
);
create index deal_products_deal_idx on public.deal_products (deal_id);

-- Quotations ---------------------------------------------------------------

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  quote_number text not null,
  title text not null,
  deal_id uuid,
  contact_id uuid,
  company_id uuid,
  currency char(3) not null default 'AED',
  current_version_id uuid,
  latest_version_no int not null default 1,
  internal_status text not null default 'draft' check (internal_status in ('draft', 'pending_approval', 'changes_requested', 'approved', 'rejected')),
  customer_status text not null default 'not_sent' check (customer_status in ('not_sent', 'sent', 'accepted', 'declined', 'expired')),
  approval_required boolean not null default true,
  sent_at timestamptz,
  responded_at timestamptz,
  owner_id uuid references auth.users (id),
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  unique (organization_id, quote_number),
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete set null (deal_id),
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id) on delete set null (contact_id),
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete set null (company_id)
);
create index quotations_org_idx on public.quotations (organization_id, created_at desc) where deleted_at is null;
create index quotations_status_idx on public.quotations (organization_id, internal_status, customer_status);
create index quotations_deal_idx on public.quotations (organization_id, deal_id);
create trigger quotations_updated_at before update on public.quotations
  for each row execute function private.set_updated_at();

create table public.quotation_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  quotation_id uuid not null,
  version_no int not null check (version_no > 0),
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'changes_requested', 'approved', 'rejected', 'superseded')),
  is_locked boolean not null default false,
  issue_date date not null default current_date,
  valid_until date,
  terms text,
  customer_notes text,
  internal_notes text,
  subtotal numeric(14, 2) not null default 0,
  discount_total numeric(14, 2) not null default 0,
  tax_total numeric(14, 2) not null default 0,
  total numeric(14, 2) not null default 0,
  submitted_by uuid references auth.users (id),
  submitted_at timestamptz,
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quotation_id, version_no),
  unique (organization_id, id),
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  check (valid_until is null or valid_until >= issue_date)
);
create trigger quotation_versions_updated_at before update on public.quotation_versions
  for each row execute function private.set_updated_at();

alter table public.quotations
  add constraint quotations_current_version_fk foreign key (organization_id, current_version_id)
  references public.quotation_versions (organization_id, id) on delete set null (current_version_id)
  deferrable initially deferred;

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  version_id uuid not null,
  product_id uuid,
  item_type text not null default 'product' check (item_type in ('product', 'service', 'custom')),
  name text not null check (char_length(name) between 1 and 300),
  description text,
  quantity numeric(14, 3) not null default 1 check (quantity > 0),
  unit text not null default 'unit',
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  tax_category text not null default 'standard' check (tax_category in ('standard', 'zero_rated', 'exempt', 'out_of_scope')),
  line_subtotal numeric(14, 2) not null default 0,
  line_discount numeric(14, 2) not null default 0,
  line_tax numeric(14, 2) not null default 0,
  line_total numeric(14, 2) not null default 0,
  sort_order int not null default 0,
  foreign key (organization_id, version_id) references public.quotation_versions (organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references public.products (organization_id, id) on delete set null (product_id)
);
create index quotation_items_version_idx on public.quotation_items (version_id, sort_order);

create table public.quotation_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  quotation_id uuid not null,
  version_id uuid not null,
  requested_by uuid not null references auth.users (id),
  requested_at timestamptz not null default now(),
  decision text not null default 'pending' check (decision in ('pending', 'approved', 'changes_requested', 'rejected', 'withdrawn')),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  comment text,
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  foreign key (organization_id, version_id) references public.quotation_versions (organization_id, id) on delete cascade,
  check (decision = 'pending' or decision = 'withdrawn' or decided_by <> requested_by)
);
create unique index quotation_approvals_one_pending_idx on public.quotation_approvals (version_id) where decision = 'pending';

create table public.quotation_responses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  quotation_id uuid not null,
  version_id uuid not null,
  event text not null check (event in ('sent', 'accepted', 'declined', 'expired', 'revision_requested')),
  channel text check (channel in ('email', 'manual', 'whatsapp', 'system')),
  notes text,
  recorded_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  foreign key (organization_id, version_id) references public.quotation_versions (organization_id, id) on delete cascade
);
create index quotation_responses_quote_idx on public.quotation_responses (quotation_id, created_at);

create table public.quotation_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  terms text,
  customer_notes text,
  validity_days int not null default 30 check (validity_days between 1 and 365),
  items jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

-- Activities (tasks, calls, meetings, follow-ups, reminders, logs) --------

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  type text not null check (type in ('task', 'call', 'meeting', 'follow_up', 'reminder', 'email', 'whatsapp')),
  subject text not null check (char_length(subject) between 1 and 300),
  description text,
  status text not null default 'open' check (status in ('open', 'in_progress', 'completed', 'cancelled')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  due_at timestamptz,
  start_at timestamptz,
  end_at timestamptz,
  all_day boolean not null default false,
  location text,
  direction text check (direction in ('inbound', 'outbound')),
  outcome text,
  duration_minutes int check (duration_minutes >= 0),
  lead_id uuid,
  contact_id uuid,
  company_id uuid,
  deal_id uuid,
  quotation_id uuid,
  recurrence text check (recurrence in ('daily', 'weekly', 'monthly')),
  recurrence_until date,
  recurrence_parent_id uuid,
  completed_at timestamptz,
  completed_by uuid references auth.users (id),
  owner_id uuid references auth.users (id),
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, lead_id) references public.leads (organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id) on delete cascade,
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete cascade,
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete cascade,
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  check (end_at is null or start_at is null or end_at >= start_at)
);
create index activities_owner_due_idx on public.activities (organization_id, owner_id, status, due_at);
create index activities_calendar_idx on public.activities (organization_id, start_at, end_at);
create index activities_lead_idx on public.activities (lead_id) where lead_id is not null;
create index activities_contact_idx on public.activities (contact_id) where contact_id is not null;
create index activities_company_idx on public.activities (company_id) where company_id is not null;
create index activities_deal_idx on public.activities (deal_id) where deal_id is not null;
create trigger activities_updated_at before update on public.activities
  for each row execute function private.set_updated_at();

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 20000),
  is_pinned boolean not null default false,
  lead_id uuid,
  contact_id uuid,
  company_id uuid,
  deal_id uuid,
  quotation_id uuid,
  owner_id uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (organization_id, lead_id) references public.leads (organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id) on delete cascade,
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete cascade,
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete cascade,
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  check (num_nonnulls(lead_id, contact_id, company_id, deal_id, quotation_id) = 1)
);
create index notes_lead_idx on public.notes (lead_id) where lead_id is not null;
create index notes_contact_idx on public.notes (contact_id) where contact_id is not null;
create index notes_company_idx on public.notes (company_id) where company_id is not null;
create index notes_deal_idx on public.notes (deal_id) where deal_id is not null;
create trigger notes_updated_at before update on public.notes
  for each row execute function private.set_updated_at();

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  lead_id uuid,
  contact_id uuid,
  company_id uuid,
  deal_id uuid,
  quotation_id uuid,
  product_id uuid,
  owner_id uuid references auth.users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (organization_id, lead_id) references public.leads (organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id) on delete cascade,
  foreign key (organization_id, company_id) references public.companies (organization_id, id) on delete cascade,
  foreign key (organization_id, deal_id) references public.deals (organization_id, id) on delete cascade,
  foreign key (organization_id, quotation_id) references public.quotations (organization_id, id) on delete cascade,
  foreign key (organization_id, product_id) references public.products (organization_id, id) on delete cascade,
  check (num_nonnulls(lead_id, contact_id, company_id, deal_id, quotation_id, product_id) = 1),
  check (storage_path like organization_id::text || '/%')
);
create index attachments_org_idx on public.attachments (organization_id, created_at desc);

-- Tags, custom fields, saved views, favourites ----------------------------

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 50),
  color text not null default 'slate',
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index tags_name_idx on public.tags (organization_id, lower(name));

create table public.record_tags (
  organization_id uuid not null,
  tag_id uuid not null,
  entity_type text not null check (entity_type in ('lead', 'contact', 'company', 'deal')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (tag_id, entity_type, entity_id),
  foreign key (organization_id, tag_id) references public.tags (organization_id, id) on delete cascade
);
create index record_tags_entity_idx on public.record_tags (organization_id, entity_type, entity_id);

create table public.custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  entity text not null check (entity in ('lead', 'contact', 'company', 'deal', 'product')),
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,40}$'),
  label text not null,
  label_ar text,
  field_type text not null check (field_type in ('text', 'textarea', 'number', 'currency', 'date', 'boolean', 'select', 'multiselect', 'email', 'phone', 'url')),
  options jsonb not null default '[]'::jsonb,
  is_required boolean not null default false,
  validation jsonb not null default '{}'::jsonb,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, entity, key)
);

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  entity text not null,
  name text not null,
  view_type text not null default 'list' check (view_type in ('list', 'kanban', 'report')),
  query jsonb not null default '{}'::jsonb,
  is_shared boolean not null default false,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_views_lookup_idx on public.saved_views (organization_id, entity, user_id);

create table public.favorites (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('lead', 'contact', 'company', 'deal', 'quotation')),
  entity_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id)
);

create table public.recently_viewed (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('lead', 'contact', 'company', 'deal', 'quotation')),
  entity_id uuid not null,
  label text not null,
  viewed_at timestamptz not null default now(),
  primary key (user_id, entity_type, entity_id)
);
create index recently_viewed_user_idx on public.recently_viewed (user_id, viewed_at desc);

-- Communication ------------------------------------------------------------

create table public.notification_preferences (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null,
  in_app boolean not null default true,
  email boolean not null default false,
  primary key (organization_id, user_id, type)
);

create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  category text not null default 'general' check (category in ('general', 'follow_up', 'quotation', 'welcome', 'other')),
  subject text not null,
  body text not null,
  is_active boolean not null default true,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);
create trigger email_templates_updated_at before update on public.email_templates
  for each row execute function private.set_updated_at();

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete cascade,
  to_email text not null,
  subject text not null,
  body_preview text,
  template_id uuid references public.email_templates (id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'not_configured')),
  provider text not null default 'resend',
  provider_message_id text,
  error text,
  lead_id uuid,
  contact_id uuid,
  deal_id uuid,
  quotation_id uuid,
  sent_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index email_logs_org_idx on public.email_logs (organization_id, created_at desc);

-- Integrations, imports, duplicates, conversions ---------------------------

create table public.integration_configurations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  provider text not null check (provider in ('meta_lead_ads', 'resend')),
  status text not null default 'not_configured' check (status in ('not_configured', 'active', 'error', 'disabled')),
  config jsonb not null default '{}'::jsonb,
  secret_ciphertext text,
  last_error text,
  last_event_at timestamptz,
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, provider)
);
create trigger integration_configurations_updated_at before update on public.integration_configurations
  for each row execute function private.set_updated_at();

create table public.meta_page_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  page_id text not null unique,
  page_name text,
  form_ids text[] not null default '{}',
  access_token_ciphertext text,
  default_owner_id uuid references auth.users (id),
  campaign_id uuid,
  is_active boolean not null default true,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, campaign_id) references public.campaigns (organization_id, id) on delete set null (campaign_id)
);

create table public.web_forms (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  public_key text not null unique default private.random_token(16),
  allowed_origins text[] not null default '{}',
  default_owner_id uuid references auth.users (id),
  campaign_id uuid,
  success_message text not null default 'Thank you. We will contact you shortly.',
  is_active boolean not null default true,
  submissions_count int not null default 0,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, campaign_id) references public.campaigns (organization_id, id) on delete set null (campaign_id)
);

create table public.import_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  entity text not null check (entity in ('lead', 'contact', 'company', 'product')),
  file_name text not null,
  file_kind text not null check (file_kind in ('csv', 'xlsx')),
  status text not null default 'validated' check (status in ('validated', 'importing', 'completed', 'completed_with_errors', 'failed', 'cancelled')),
  mapping jsonb not null default '{}'::jsonb,
  options jsonb not null default '{}'::jsonb,
  total_rows int not null default 0,
  valid_rows int not null default 0,
  invalid_rows int not null default 0,
  duplicate_rows int not null default 0,
  imported_rows int not null default 0,
  failed_rows int not null default 0,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (organization_id, id)
);
create index import_jobs_org_idx on public.import_jobs (organization_id, created_at desc);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  row_number int not null,
  data jsonb not null,
  status text not null default 'valid' check (status in ('valid', 'invalid', 'duplicate', 'imported', 'failed', 'skipped')),
  errors jsonb not null default '[]'::jsonb,
  record_id uuid,
  unique (job_id, row_number),
  foreign key (organization_id, job_id) references public.import_jobs (organization_id, id) on delete cascade
);
create index import_rows_job_status_idx on public.import_rows (job_id, status);

create table public.duplicate_candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  record_type text not null check (record_type in ('lead', 'contact')),
  record_id uuid not null,
  match_type text not null check (match_type in ('lead', 'contact')),
  match_id uuid not null,
  reasons text[] not null,
  score int not null check (score between 0 and 100),
  status text not null default 'pending' check (status in ('pending', 'not_duplicate', 'merged', 'archived')),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (record_type, record_id, match_type, match_id),
  check (not (record_type = match_type and record_id = match_id))
);
create index duplicate_candidates_pending_idx on public.duplicate_candidates (organization_id, status, created_at desc);

create table public.lead_conversions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  lead_id uuid not null unique,
  contact_id uuid not null,
  company_id uuid,
  deal_id uuid,
  converted_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, lead_id) references public.leads (organization_id, id) on delete cascade,
  foreign key (organization_id, contact_id) references public.contacts (organization_id, id),
  foreign key (organization_id, company_id) references public.companies (organization_id, id),
  foreign key (organization_id, deal_id) references public.deals (organization_id, id)
);

-- Automation ---------------------------------------------------------------

create table public.automation_workflows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  description text,
  trigger_event text not null check (trigger_event in ('lead.created', 'lead.assigned', 'lead.status_changed', 'deal.created', 'deal.stage_changed', 'quotation.approved', 'task.overdue')),
  conditions jsonb not null default '[]'::jsonb check (jsonb_typeof(conditions) = 'array'),
  actions jsonb not null default '[]'::jsonb check (jsonb_typeof(actions) = 'array' and jsonb_array_length(actions) between 1 and 10),
  is_active boolean not null default false,
  max_runs_per_hour int not null default 200 check (max_runs_per_hour between 1 and 5000),
  run_count int not null default 0,
  last_run_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index automation_workflows_trigger_idx on public.automation_workflows (organization_id, trigger_event) where is_active;
create trigger automation_workflows_updated_at before update on public.automation_workflows
  for each row execute function private.set_updated_at();

create table public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workflow_id uuid not null,
  trigger_event text not null,
  entity_type text not null,
  entity_id uuid not null,
  depth int not null default 0,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'skipped')),
  attempts int not null default 0,
  result jsonb not null default '[]'::jsonb,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  foreign key (organization_id, workflow_id) references public.automation_workflows (organization_id, id) on delete cascade
);
create index automation_executions_workflow_idx on public.automation_executions (workflow_id, created_at desc);
create index automation_executions_status_idx on public.automation_executions (status, created_at);
