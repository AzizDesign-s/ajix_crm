-- AJIX CRM — 0600 Platform operations: provisioning, subscription lifecycle,
-- module management, invitations, role delegation, billing, support access,
-- background jobs, scheduled maintenance and offboarding.

-- ---------------------------------------------------------------------------
-- Organization defaults
-- ---------------------------------------------------------------------------

create or replace function private.seed_default_roles(p_org uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid;
  v_manager uuid;
  v_user uuid;
begin
  insert into public.organization_roles (organization_id, key, name, description, is_system, is_superuser, rank)
  values (p_org, 'org_admin', 'Organization Administrator', 'Full access to the workspace, settings, users and billing information.', true, true, 100)
  returning id into v_admin;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'manager', 'Manager', 'Manages a team: sees and edits team records, approves quotations, views reports.', true, 50)
  returning id into v_manager;

  insert into public.organization_roles (organization_id, key, name, description, is_system, rank)
  values (p_org, 'standard_user', 'Standard User', 'Works on records they own.', true, 10)
  returning id into v_user;

  -- Manager: team scope across CRM, approvals, reports and exports.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_manager, p.key,
         case when p.supports_scope then 'team'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.key not in ('roles.manage', 'settings.manage', 'integrations.manage', 'customization.manage', 'audit.read', 'team.manage');

  -- Standard user: own records; no delete, export, approval or admin actions.
  insert into public.role_permissions (organization_id, role_id, permission_key, scope)
  select p_org, v_user, p.key,
         case when p.supports_scope then 'own'::public.record_scope else 'all'::public.record_scope end
  from public.permissions p
  where p.action in ('read', 'create', 'update', 'convert', 'send', 'log')
    and p.module_key not in ('team', 'roles', 'settings', 'automation', 'customization', 'marketing');

  return v_admin;
end;
$$;

create or replace function private.seed_organization_defaults(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pipeline uuid;
begin
  insert into public.organization_settings (organization_id) values (p_org) on conflict do nothing;

  insert into public.lead_statuses (organization_id, key, name, name_ar, category, color, sort_order, is_default, is_system) values
    (p_org, 'new', 'New', 'جديد', 'open', 'blue', 1, true, true),
    (p_org, 'contacted', 'Contacted', 'تم التواصل', 'open', 'violet', 2, false, true),
    (p_org, 'in_progress', 'In Progress', 'قيد المتابعة', 'open', 'amber', 3, false, true),
    (p_org, 'qualified', 'Qualified', 'مؤهل', 'qualified', 'green', 4, false, true),
    (p_org, 'unqualified', 'Unqualified', 'غير مؤهل', 'unqualified', 'slate', 5, false, true),
    (p_org, 'converted', 'Converted', 'تم التحويل', 'converted', 'indigo', 6, false, true);

  insert into public.lead_sources (organization_id, key, name, name_ar, is_system, sort_order) values
    (p_org, 'meta_ads', 'Meta Ads', 'إعلانات ميتا', true, 1),
    (p_org, 'website', 'Website', 'الموقع الإلكتروني', true, 2),
    (p_org, 'manual', 'Manual entry', 'إدخال يدوي', true, 3),
    (p_org, 'phone_call', 'Phone call', 'مكالمة هاتفية', true, 4),
    (p_org, 'whatsapp', 'WhatsApp', 'واتساب', true, 5),
    (p_org, 'referral', 'Referral', 'إحالة', true, 6),
    (p_org, 'email', 'Email', 'البريد الإلكتروني', true, 7),
    (p_org, 'excel_import', 'Excel import', 'استيراد Excel', true, 8),
    (p_org, 'csv_import', 'CSV import', 'استيراد CSV', true, 9),
    (p_org, 'campaign', 'Campaign', 'حملة', true, 10),
    (p_org, 'walk_in', 'Walk-in', 'زيارة مباشرة', true, 11),
    (p_org, 'other', 'Other', 'أخرى', true, 12);

  insert into public.pipelines (organization_id, name, is_default, sort_order)
  values (p_org, 'Sales Pipeline', true, 1)
  returning id into v_pipeline;

  insert into public.pipeline_stages (organization_id, pipeline_id, name, name_ar, kind, probability, sort_order, color, required_fields) values
    (p_org, v_pipeline, 'Opportunity', 'فرصة', 'open', 10, 1, 'slate', '{}'),
    (p_org, v_pipeline, 'Requirement Gathering', 'جمع المتطلبات', 'open', 20, 2, 'blue', '{}'),
    (p_org, v_pipeline, 'Proposal Preparation', 'إعداد العرض', 'open', 40, 3, 'violet', '{}'),
    (p_org, v_pipeline, 'Quotation Shared', 'تم إرسال عرض السعر', 'open', 60, 4, 'indigo', '{value}'),
    (p_org, v_pipeline, 'Negotiation', 'التفاوض', 'open', 80, 5, 'amber', '{value}'),
    (p_org, v_pipeline, 'Won', 'تم الفوز', 'won', 100, 6, 'green', '{value}'),
    (p_org, v_pipeline, 'Lost', 'خسارة', 'lost', 0, 7, 'red', '{}');
end;
$$;

-- Insert activation rows for every entitled, non-system module that does not
-- have one yet. Existing deactivations are preserved.
create or replace function private.ensure_module_activations(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_module_activations (organization_id, module_key, is_active, changed_by)
  select p_org, m.key, true, (select auth.uid())
  from public.modules m
  where m.category <> 'system' and private.module_entitled(p_org, m.key)
  on conflict (organization_id, module_key) do nothing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------

create or replace function private.create_invitation_row(
  p_kind text, p_org uuid, p_email text, p_full_name text, p_role uuid, p_platform_role uuid, p_team uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.random_token(32);
begin
  update public.invitations set status = 'revoked'
  where status = 'pending' and email = lower(btrim(p_email))::extensions.citext
    and coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(p_org, '00000000-0000-0000-0000-000000000000'::uuid);

  insert into public.invitations (kind, organization_id, email, full_name, role_id, platform_role_id, team_id, token_hash, invited_by)
  values (p_kind, p_org, lower(btrim(p_email)), p_full_name, p_role, p_platform_role, p_team, private.sha256_hex(v_token), (select auth.uid()));
  return v_token;
end;
$$;

create or replace function public.create_org_invitation(p_org uuid, p_email text, p_role_id uuid, p_team_id uuid default null, p_full_name text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.organization_roles%rowtype;
  v_caller_rank int;
  v_caller_super boolean;
begin
  if not (private.crm_allowed(p_org, 'team', 'team.manage', true)
          or private.has_platform_permission('organizations.manage')) then
    perform private.forbid();
  end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.fail('Enter a valid email address.');
  end if;
  select * into v_role from public.organization_roles r where r.id = p_role_id and r.organization_id = p_org;
  if not found then perform private.fail('Role not found.'); end if;

  if not private.has_platform_permission('organizations.manage') then
    select r.rank, r.is_superuser into v_caller_rank, v_caller_super
    from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active';
    if not v_caller_super and v_role.rank >= v_caller_rank then
      perform private.forbid('You can only invite users into roles below your own.');
    end if;
  end if;

  if exists (
    select 1 from public.organization_memberships m join auth.users u on u.id = m.user_id
    where m.organization_id = p_org and lower(u.email) = lower(btrim(p_email)) and m.status = 'active') then
    perform private.fail('This person is already an active member of the organization.');
  end if;

  perform private.log_audit('organization', p_org, 'invitation.created', 'invitations', null, lower(btrim(p_email)), jsonb_build_object('role', v_role.key));
  return private.create_invitation_row('organization', p_org, p_email, p_full_name, p_role_id, null, p_team_id);
end;
$$;

create or replace function public.create_platform_invitation(p_email text, p_platform_role_id uuid, p_full_name text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('platform_users.manage') then
    perform private.forbid();
  end if;
  if not exists (select 1 from public.platform_roles r where r.id = p_platform_role_id) then
    perform private.fail('Platform role not found.');
  end if;
  if (select r.key from public.platform_roles r where r.id = p_platform_role_id) = 'super_admin'
     and not private.has_platform_permission('platform.all') then
    perform private.forbid('Only a Super Admin can invite another Super Admin.');
  end if;
  perform private.log_audit('platform', null, 'platform_invitation.created', 'invitations', null, lower(btrim(p_email)), null);
  return private.create_invitation_row('platform', null, p_email, p_full_name, null, p_platform_role_id, null);
end;
$$;

-- Public lookup used by the accept-invitation screen (no sensitive data).
create or replace function public.get_invitation(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'email', i.email,
    'full_name', i.full_name,
    'kind', i.kind,
    'status', case when i.status = 'pending' and i.expires_at < now() then 'expired' else i.status end,
    'organization_name', o.name,
    'role_name', coalesce(r.name, pr.name),
    'expires_at', i.expires_at
  )
  from public.invitations i
  left join public.organizations o on o.id = i.organization_id
  left join public.organization_roles r on r.id = i.role_id
  left join public.platform_roles pr on pr.id = i.platform_role_id
  where i.token_hash = private.sha256_hex(p_token)
$$;

create or replace function public.accept_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invitations%rowtype;
  v_uid uuid := (select auth.uid());
  v_email text;
begin
  if v_uid is null then perform private.forbid('Sign in to accept this invitation.'); end if;
  select * into v_inv from public.invitations i where i.token_hash = private.sha256_hex(p_token) for update;
  if not found then perform private.fail('Invitation not found.'); end if;
  if v_inv.status <> 'pending' then perform private.fail('This invitation is no longer valid.'); end if;
  if v_inv.expires_at < now() then
    update public.invitations set status = 'expired' where id = v_inv.id;
    perform private.fail('This invitation has expired. Ask your administrator to send a new one.');
  end if;
  select u.email into v_email from auth.users u where u.id = v_uid;
  if lower(v_email) <> lower(v_inv.email::text) then
    perform private.forbid('This invitation was sent to a different email address.');
  end if;

  if v_inv.kind = 'organization' then
    insert into public.organization_memberships (organization_id, user_id, role_id, team_id, status, invited_by, joined_at)
    values (v_inv.organization_id, v_uid, v_inv.role_id, v_inv.team_id, 'active', v_inv.invited_by, now())
    on conflict (organization_id, user_id) do update
      set status = 'active', role_id = excluded.role_id, team_id = excluded.team_id, joined_at = now(), deactivated_at = null;
    update public.organizations set owner_user_id = coalesce(owner_user_id, v_uid)
    where id = v_inv.organization_id
      and exists (select 1 from public.organization_roles r where r.id = v_inv.role_id and r.is_superuser);
  else
    insert into public.platform_users (user_id, role_id, status, invited_by)
    values (v_uid, v_inv.platform_role_id, 'active', v_inv.invited_by)
    on conflict (user_id) do update set role_id = excluded.role_id, status = 'active', deactivated_at = null;
  end if;

  update public.profiles set full_name = coalesce(full_name, v_inv.full_name) where id = v_uid;
  update public.invitations set status = 'accepted', accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  perform private.log_audit(case when v_inv.kind = 'organization' then 'organization' else 'platform' end,
    v_inv.organization_id, 'invitation.accepted', 'invitations', v_inv.id, v_inv.email::text, null);
  return jsonb_build_object('kind', v_inv.kind, 'organization_id', v_inv.organization_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- Provisioning
-- ---------------------------------------------------------------------------

create or replace function public.provision_organization(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_admin_role uuid;
  v_pv public.package_versions%rowtype;
  v_sub uuid;
  v_mode text := coalesce(p #>> '{subscription,mode}', 'trial');
  v_cycle text := coalesce(p #>> '{subscription,billing_cycle}', 'monthly');
  v_months int := coalesce((p #>> '{subscription,period_months}')::int, case when v_cycle = 'annual' then 12 else 1 end);
  v_price numeric;
  v_token text;
  v_module text;
begin
  if not private.has_platform_permission('organizations.manage') then
    perform private.forbid();
  end if;
  select * into v_pv from public.package_versions pv where pv.id = (p ->> 'package_version_id')::uuid and pv.is_published;
  if not found then perform private.fail('Select a published package version.'); end if;
  if coalesce(p #>> '{owner,email}', '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform private.fail('A valid organization administrator email is required.');
  end if;

  insert into public.organizations (name, slug, industry, contact_name, contact_email, contact_phone, website, country, city, address,
    tax_registration_number, timezone, currency, default_locale, created_by)
  values (
    btrim(p ->> 'name'), lower(btrim(p ->> 'slug')), p ->> 'industry', p ->> 'contact_name', nullif(p ->> 'contact_email', ''),
    p ->> 'contact_phone', p ->> 'website', coalesce(nullif(p ->> 'country', ''), 'AE'), p ->> 'city', p ->> 'address',
    p ->> 'tax_registration_number', coalesce(nullif(p ->> 'timezone', ''), 'Asia/Dubai'),
    coalesce(nullif(p ->> 'currency', ''), 'AED'), coalesce(nullif(p ->> 'default_locale', ''), 'en'), (select auth.uid())
  )
  returning id into v_org;

  perform private.seed_organization_defaults(v_org);
  v_admin_role := private.seed_default_roles(v_org);

  v_price := coalesce((p #>> '{subscription,price}')::numeric,
    case when v_cycle = 'annual' then v_pv.annual_price else v_pv.monthly_price end, 0);

  insert into public.subscriptions (organization_id, package_version_id, status, billing_cycle, price, currency, user_limit, storage_limit_mb,
    feature_limits, trial_ends_at, current_period_start, current_period_end, grace_period_days, created_by)
  values (
    v_org, v_pv.id, case when v_mode = 'active' then 'active'::public.subscription_status else 'trialing'::public.subscription_status end,
    v_cycle, v_price, v_pv.currency,
    coalesce((p #>> '{subscription,user_limit}')::int, v_pv.user_limit),
    coalesce((p #>> '{subscription,storage_limit_mb}')::int, v_pv.storage_limit_mb),
    v_pv.feature_limits,
    case when v_mode = 'active' then null else now() + make_interval(days => v_pv.trial_days) end,
    now(),
    case when v_mode = 'active' then now() + make_interval(months => v_months) else now() + make_interval(days => v_pv.trial_days) end,
    coalesce((p #>> '{subscription,grace_period_days}')::int, 7),
    (select auth.uid())
  )
  returning id into v_sub;

  insert into public.subscription_history (subscription_id, organization_id, event, to_status, details, actor_id)
  values (v_sub, v_org, case when v_mode = 'active' then 'activated' else 'trial_started' end,
          case when v_mode = 'active' then 'active'::public.subscription_status else 'trialing'::public.subscription_status end,
          jsonb_build_object('package_version_id', v_pv.id, 'price', v_price, 'billing_cycle', v_cycle), (select auth.uid()));

  for v_module in select jsonb_array_elements_text(coalesce(p -> 'extra_modules', '[]'::jsonb)) loop
    if exists (select 1 from public.package_version_modules pvm where pvm.package_version_id = v_pv.id and pvm.module_key = v_module and pvm.inclusion = 'optional') then
      insert into public.organization_module_entitlements (organization_id, module_key, grant_type, reason, created_by)
      values (v_org, v_module, 'grant', 'Optional module selected at provisioning', (select auth.uid()));
    end if;
  end loop;

  perform private.ensure_module_activations(v_org);
  v_token := private.create_invitation_row('organization', v_org, p #>> '{owner,email}', p #>> '{owner,full_name}', v_admin_role, null, null);
  update public.organizations set contact_email = coalesce(contact_email, (p #>> '{owner,email}')::extensions.citext) where id = v_org;

  perform private.log_audit('platform', v_org, 'organization.provisioned', 'organizations', v_org, btrim(p ->> 'name'),
    jsonb_build_object('package_version_id', v_pv.id, 'mode', v_mode));
  return jsonb_build_object('organization_id', v_org, 'subscription_id', v_sub, 'invitation_token', v_token);
end;
$$;

create or replace function public.set_organization_status(p_org uuid, p_status public.org_status, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.org_status;
  v_days int;
begin
  if not private.has_platform_permission('organizations.manage') then perform private.forbid(); end if;
  select status into v_old from public.organizations where id = p_org for update;
  if not found then perform private.fail('Organization not found.'); end if;
  if p_status in ('suspended', 'archived', 'offboarding') and coalesce(btrim(p_reason), '') = '' then
    perform private.fail('A reason is required.');
  end if;
  select coalesce((s.data_settings ->> 'retention_days_after_offboarding')::int, 90) into v_days
  from public.organization_settings s where s.organization_id = p_org;

  update public.organizations set
    status = p_status,
    suspended_at = case when p_status = 'suspended' then now() when p_status = 'active' then null else suspended_at end,
    suspension_reason = case when p_status in ('suspended', 'archived', 'offboarding') then p_reason when p_status = 'active' then null else suspension_reason end,
    archived_at = case when p_status = 'archived' then now() when p_status = 'active' then null else archived_at end,
    offboarding_requested_at = case when p_status = 'offboarding' then now() when p_status = 'active' then null else offboarding_requested_at end,
    data_retention_until = case when p_status = 'offboarding' then current_date + coalesce(v_days, 90) when p_status = 'active' then null else data_retention_until end
  where id = p_org;
  perform private.log_audit('platform', p_org, 'organization.status_changed', 'organizations', p_org, p_reason,
    jsonb_build_object('from', v_old, 'to', p_status));
end;
$$;

-- Permanent deletion after the retention window. Requires the organization
-- to be in offboarding and the retention date to have passed (or an explicit
-- confirmation of the slug by a platform user with organizations.delete).
create or replace function public.purge_organization(p_org uuid, p_confirm_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations%rowtype;
begin
  if not private.has_platform_permission('organizations.delete') then perform private.forbid(); end if;
  select * into v_org from public.organizations where id = p_org for update;
  if not found then perform private.fail('Organization not found.'); end if;
  if v_org.status <> 'offboarding' then perform private.fail('Only organizations in offboarding can be purged.'); end if;
  if lower(p_confirm_slug) <> lower(v_org.slug::text) then perform private.fail('Confirmation does not match the organization slug.'); end if;
  if v_org.data_retention_until is not null and v_org.data_retention_until > current_date then
    perform private.fail('The retention period ends on ' || v_org.data_retention_until || '.');
  end if;
  perform private.log_audit('platform', null, 'organization.purged', 'organizations', p_org, v_org.name, null);
  perform private.allow_workflow('purge');
  delete from public.billing_payments where organization_id = p_org;
  delete from public.billing_credit_adjustments where organization_id = p_org;
  delete from public.billing_invoice_items where invoice_id in (select id from public.billing_invoices where organization_id = p_org);
  delete from public.billing_invoices where organization_id = p_org;
  delete from public.organizations where id = p_org;
  perform private.end_workflow('purge');
end;
$$;

-- ---------------------------------------------------------------------------
-- Subscription lifecycle
-- ---------------------------------------------------------------------------

create or replace function public.change_subscription(p_org uuid, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.subscriptions%rowtype;
  v_pv public.package_versions%rowtype;
  v_from public.subscription_status;
  v_months int := coalesce((p ->> 'months')::int, 1);
  v_new_id uuid;
begin
  if not private.has_platform_permission('subscriptions.manage') then perform private.forbid(); end if;

  select * into v_sub from public.subscriptions s
  where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc
  limit 1 for update;
  if not found then perform private.fail('Organization has no subscription.'); end if;
  v_from := v_sub.status;

  if p_action = 'activate' then
    if v_sub.status not in ('trialing', 'grace', 'expired', 'suspended') then
      perform private.fail('Only trial, grace, expired or suspended subscriptions can be activated.');
    end if;
    update public.subscriptions set status = 'active', trial_ends_at = null, grace_ends_at = null, suspended_at = null,
      billing_cycle = coalesce(p ->> 'billing_cycle', billing_cycle),
      price = coalesce((p ->> 'price')::numeric, price),
      current_period_start = now(), current_period_end = now() + make_interval(months => v_months)
    where id = v_sub.id;
  elsif p_action = 'start_trial' then
    if v_sub.status not in ('expired', 'cancelled') and v_sub.status <> 'trialing' then
      perform private.fail('A trial can only be started for a new, expired or cancelled subscription.');
    end if;
    update public.subscriptions set status = 'trialing',
      trial_ends_at = now() + make_interval(days => coalesce((p ->> 'days')::int, 14)),
      current_period_end = now() + make_interval(days => coalesce((p ->> 'days')::int, 14)), grace_ends_at = null
    where id = v_sub.id;
  elsif p_action = 'renew' then
    if v_sub.status not in ('active', 'grace', 'expired') then
      perform private.fail('Only active, grace or expired subscriptions can be renewed.');
    end if;
    update public.subscriptions set status = 'active', grace_ends_at = null,
      current_period_start = greatest(coalesce(current_period_end, now()), case when v_sub.status = 'expired' then now() else coalesce(current_period_end, now()) end),
      current_period_end = greatest(coalesce(current_period_end, now()), case when v_sub.status = 'expired' then now() else coalesce(current_period_end, now()) end) + make_interval(months => v_months),
      price = coalesce((p ->> 'price')::numeric, price)
    where id = v_sub.id;
  elsif p_action = 'change_package' then
    select * into v_pv from public.package_versions pv where pv.id = (p ->> 'package_version_id')::uuid and pv.is_published;
    if not found then perform private.fail('Select a published package version.'); end if;
    if coalesce(p ->> 'effective', 'now') = 'period_end' then
      update public.subscriptions set scheduled_change = jsonb_build_object(
        'action', 'change_package', 'package_version_id', v_pv.id, 'price', p ->> 'price', 'effective_at', current_period_end,
        'scheduled_by', (select auth.uid()))
      where id = v_sub.id;
    else
      update public.subscriptions set package_version_id = v_pv.id,
        price = coalesce((p ->> 'price')::numeric, case when billing_cycle = 'annual' then v_pv.annual_price else v_pv.monthly_price end, price),
        user_limit = coalesce((p ->> 'user_limit')::int, v_pv.user_limit),
        storage_limit_mb = coalesce((p ->> 'storage_limit_mb')::int, v_pv.storage_limit_mb),
        feature_limits = v_pv.feature_limits, scheduled_change = null
      where id = v_sub.id;
      perform private.ensure_module_activations(p_org);
    end if;
  elsif p_action = 'cancel_scheduled_change' then
    update public.subscriptions set scheduled_change = null where id = v_sub.id;
  elsif p_action = 'update_limits' then
    update public.subscriptions set
      user_limit = coalesce((p ->> 'user_limit')::int, user_limit),
      storage_limit_mb = coalesce((p ->> 'storage_limit_mb')::int, storage_limit_mb),
      grace_period_days = coalesce((p ->> 'grace_period_days')::int, grace_period_days)
    where id = v_sub.id;
  elsif p_action = 'suspend' then
    if v_sub.status in ('cancelled', 'expired', 'suspended') then perform private.fail('Subscription cannot be suspended in its current state.'); end if;
    update public.subscriptions set status = 'suspended', suspended_at = now() where id = v_sub.id;
  elsif p_action = 'reactivate' then
    if v_sub.status <> 'suspended' then perform private.fail('Only suspended subscriptions can be reactivated.'); end if;
    update public.subscriptions set status = case when trial_ends_at is not null and trial_ends_at > now() then 'trialing'::public.subscription_status else 'active'::public.subscription_status end,
      suspended_at = null where id = v_sub.id;
  elsif p_action = 'expire' then
    update public.subscriptions set status = 'expired', grace_ends_at = null where id = v_sub.id;
  elsif p_action = 'cancel' then
    if coalesce(btrim(p ->> 'reason'), '') = '' then perform private.fail('A cancellation reason is required.'); end if;
    update public.subscriptions set status = 'cancelled', cancelled_at = now(), cancel_reason = p ->> 'reason' where id = v_sub.id;
  elsif p_action = 'new_subscription' then
    if v_sub.status not in ('cancelled', 'expired') then
      perform private.fail('Create a new subscription only after the previous one has ended.');
    end if;
    select * into v_pv from public.package_versions pv where pv.id = (p ->> 'package_version_id')::uuid and pv.is_published;
    if not found then perform private.fail('Select a published package version.'); end if;
    insert into public.subscriptions (organization_id, package_version_id, status, billing_cycle, price, currency, user_limit, storage_limit_mb,
      feature_limits, current_period_start, current_period_end, created_by)
    values (p_org, v_pv.id, 'active', coalesce(p ->> 'billing_cycle', 'monthly'),
      coalesce((p ->> 'price')::numeric, v_pv.monthly_price, 0), v_pv.currency, v_pv.user_limit, v_pv.storage_limit_mb,
      v_pv.feature_limits, now(), now() + make_interval(months => v_months), (select auth.uid()))
    returning id into v_new_id;
    perform private.ensure_module_activations(p_org);
  else
    perform private.fail('Unknown subscription action.');
  end if;

  insert into public.subscription_history (subscription_id, organization_id, event, from_status, to_status, details, actor_id)
  select coalesce(v_new_id, v_sub.id), p_org, p_action, v_from, s.status, coalesce(p, '{}'::jsonb), (select auth.uid())
  from public.subscriptions s where s.id = coalesce(v_new_id, v_sub.id);

  perform private.log_audit('platform', p_org, 'subscription.' || p_action, 'subscriptions', coalesce(v_new_id, v_sub.id), null, coalesce(p, '{}'::jsonb));
  return (select to_jsonb(s) from public.subscriptions s where s.id = coalesce(v_new_id, v_sub.id));
end;
$$;

-- ---------------------------------------------------------------------------
-- Module entitlement and activation
-- ---------------------------------------------------------------------------

create or replace function public.set_module_entitlement(p_org uuid, p_module text, p_grant_type text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('modules.manage') then perform private.forbid(); end if;
  if exists (select 1 from public.modules m where m.key = p_module and m.category = 'system') then
    perform private.fail('System modules are always available.');
  end if;
  if p_grant_type is null then
    delete from public.organization_module_entitlements where organization_id = p_org and module_key = p_module;
  elsif p_grant_type in ('grant', 'revoke') then
    insert into public.organization_module_entitlements (organization_id, module_key, grant_type, reason, created_by)
    values (p_org, p_module, p_grant_type, p_reason, (select auth.uid()))
    on conflict (organization_id, module_key) do update set grant_type = excluded.grant_type, reason = excluded.reason,
      created_by = excluded.created_by, created_at = now();
  else
    perform private.fail('Invalid entitlement type.');
  end if;
  insert into public.module_activation_history (organization_id, module_key, action, actor_id)
  values (p_org, p_module, case p_grant_type when 'grant' then 'entitlement_granted' when 'revoke' then 'entitlement_revoked' else 'entitlement_cleared' end, (select auth.uid()));
  perform private.ensure_module_activations(p_org);
  perform private.log_audit('platform', p_org, 'module.entitlement_' || coalesce(p_grant_type, 'cleared'), 'modules', null, p_module, null);
end;
$$;

create or replace function public.set_module_activation(p_org uuid, p_module text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing text;
  v_dependent text;
begin
  if not (private.has_platform_permission('modules.manage') or private.crm_allowed(p_org, 'settings', 'settings.manage', true)) then
    perform private.forbid();
  end if;
  if exists (select 1 from public.modules m where m.key = p_module and m.category = 'system') then
    perform private.fail('System modules cannot be deactivated.');
  end if;
  if p_active then
    if not private.module_entitled(p_org, p_module) then
      perform private.fail('This module is not included in the current subscription.');
    end if;
    select string_agg(d.depends_on, ', ') into v_missing
    from public.module_dependencies d
    where d.module_key = p_module and not private.module_enabled(p_org, d.depends_on)
      and not exists (select 1 from public.modules m where m.key = d.depends_on and m.category = 'system');
    if v_missing is not null then
      perform private.fail('Activate the required modules first: ' || v_missing);
    end if;
  else
    select string_agg(d.module_key, ', ') into v_dependent
    from public.module_dependencies d
    join public.organization_module_activations a on a.organization_id = p_org and a.module_key = d.module_key and a.is_active
    where d.depends_on = p_module;
    if v_dependent is not null then
      perform private.fail('Deactivate the dependent modules first: ' || v_dependent);
    end if;
  end if;

  insert into public.organization_module_activations (organization_id, module_key, is_active, changed_by, changed_at)
  values (p_org, p_module, p_active, (select auth.uid()), now())
  on conflict (organization_id, module_key) do update set is_active = excluded.is_active, changed_by = excluded.changed_by, changed_at = now();
  insert into public.module_activation_history (organization_id, module_key, action, actor_id)
  values (p_org, p_module, case when p_active then 'activated' else 'deactivated' end, (select auth.uid()));
  perform private.log_audit(case when private.is_platform_user() then 'platform' else 'organization' end, p_org,
    case when p_active then 'module.activated' else 'module.deactivated' end, 'modules', null, p_module, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Roles, permission delegation and memberships
-- ---------------------------------------------------------------------------

create or replace function private.scope_rank(p_scope public.record_scope)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_scope when 'own' then 1 when 'team' then 2 when 'all' then 3 else 0 end
$$;

create or replace function public.save_role(p_org uuid, p_role_id uuid, p_name text, p_description text, p_rank int, p_permissions jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.organization_roles%rowtype;
  v_caller public.organization_roles%rowtype;
  v_item jsonb;
  v_key text;
  v_scope public.record_scope;
  v_caller_scope public.record_scope;
  v_id uuid := p_role_id;
begin
  if not private.crm_allowed(p_org, 'roles', 'roles.manage', true) then perform private.forbid(); end if;
  select r.* into v_caller from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active';

  if not v_caller.is_superuser and coalesce(p_rank, 10) >= v_caller.rank then
    perform private.forbid('A role you manage must rank below your own role.');
  end if;

  if v_id is null then
    insert into public.organization_roles (organization_id, key, name, description, rank, created_by)
    values (p_org, regexp_replace(lower(btrim(p_name)), '[^a-z0-9]+', '_', 'g') || '_' || substr(private.random_token(3), 1, 4),
            btrim(p_name), p_description, coalesce(p_rank, 10), (select auth.uid()))
    returning id into v_id;
  else
    select * into v_role from public.organization_roles r where r.id = v_id and r.organization_id = p_org for update;
    if not found then perform private.fail('Role not found.'); end if;
    if v_role.is_superuser then perform private.fail('The Organization Administrator role always has full access.'); end if;
    if not v_caller.is_superuser and v_role.rank >= v_caller.rank then
      perform private.forbid('You cannot modify a role at or above your own.');
    end if;
    update public.organization_roles set name = btrim(p_name), description = p_description,
      rank = case when is_system then rank else coalesce(p_rank, rank) end
    where id = v_id;
  end if;

  delete from public.role_permissions where role_id = v_id;
  for v_item in select * from jsonb_array_elements(coalesce(p_permissions, '[]'::jsonb)) loop
    v_key := v_item ->> 'key';
    v_scope := coalesce(v_item ->> 'scope', 'all')::public.record_scope;
    if not exists (select 1 from public.permissions p where p.key = v_key) then
      perform private.fail('Unknown permission: ' || v_key);
    end if;
    if not v_caller.is_superuser then
      v_caller_scope := private.permission_scope(p_org, v_key);
      if v_caller_scope is null or private.scope_rank(v_scope) > private.scope_rank(v_caller_scope) then
        perform private.forbid('You cannot grant ' || v_key || ' beyond your own access.');
      end if;
    end if;
    insert into public.role_permissions (organization_id, role_id, permission_key, scope) values (p_org, v_id, v_key, v_scope);
  end loop;
  return v_id;
end;
$$;

create or replace function public.save_field_permissions(p_org uuid, p_role_id uuid, p_rules jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.organization_roles%rowtype;
  v_rule jsonb;
begin
  if not private.crm_allowed(p_org, 'roles', 'roles.manage', true) then perform private.forbid(); end if;
  select * into v_role from public.organization_roles r where r.id = p_role_id and r.organization_id = p_org;
  if not found then perform private.fail('Role not found.'); end if;
  if v_role.is_superuser then perform private.fail('Field rules do not apply to the Organization Administrator role.'); end if;
  delete from public.field_permissions where role_id = p_role_id;
  for v_rule in select * from jsonb_array_elements(coalesce(p_rules, '[]'::jsonb)) loop
    if v_rule ->> 'access' <> 'edit' then
      insert into public.field_permissions (organization_id, role_id, entity, field, access)
      values (p_org, p_role_id, v_rule ->> 'entity', v_rule ->> 'field', v_rule ->> 'access');
    end if;
  end loop;
  perform private.log_audit('organization', p_org, 'role.field_permissions_updated', 'organization_roles', p_role_id, null, p_rules);
end;
$$;

create or replace function public.update_membership(p_membership_id uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.organization_memberships%rowtype;
  v_target_role public.organization_roles%rowtype;
  v_current_role public.organization_roles%rowtype;
  v_caller public.organization_roles%rowtype;
  v_new_role uuid;
  v_new_status public.membership_status;
begin
  select * into v_m from public.organization_memberships m where m.id = p_membership_id for update;
  if not found then perform private.fail('Member not found.'); end if;
  if not private.crm_allowed(v_m.organization_id, 'team', 'team.manage', true) then perform private.forbid(); end if;

  select r.* into v_caller from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
  where m.organization_id = v_m.organization_id and m.user_id = (select auth.uid()) and m.status = 'active';
  select * into v_current_role from public.organization_roles where id = v_m.role_id;

  if v_m.user_id = (select auth.uid()) and (p ? 'role_id' or p ? 'status') then
    perform private.fail('You cannot change your own role or status.');
  end if;
  if not v_caller.is_superuser and v_current_role.rank >= v_caller.rank then
    perform private.forbid('You cannot manage a member whose role is at or above your own.');
  end if;

  v_new_role := coalesce((p ->> 'role_id')::uuid, v_m.role_id);
  v_new_status := coalesce((p ->> 'status')::public.membership_status, v_m.status);
  select * into v_target_role from public.organization_roles where id = v_new_role and organization_id = v_m.organization_id;
  if not found then perform private.fail('Role not found.'); end if;
  if not v_caller.is_superuser and v_target_role.rank >= v_caller.rank then
    perform private.forbid('You can only assign roles below your own.');
  end if;

  if v_current_role.is_superuser and (not v_target_role.is_superuser or v_new_status <> 'active') and not exists (
    select 1 from public.organization_memberships m join public.organization_roles r on r.id = m.role_id
    where m.organization_id = v_m.organization_id and m.status = 'active' and r.is_superuser and m.id <> v_m.id) then
    perform private.fail('The organization must keep at least one active administrator.');
  end if;

  update public.organization_memberships set
    role_id = v_new_role,
    status = v_new_status,
    team_id = case when p ? 'team_id' then (p ->> 'team_id')::uuid else team_id end,
    department_id = case when p ? 'department_id' then (p ->> 'department_id')::uuid else department_id end,
    job_title = case when p ? 'job_title' then p ->> 'job_title' else job_title end,
    deactivated_at = case when v_new_status = 'deactivated' then now() when v_new_status = 'active' then null else deactivated_at end
  where id = v_m.id;
end;
$$;

create or replace function public.reassign_records(p_org uuid, p_from uuid, p_to uuid, p_entities text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_n int;
begin
  if not private.crm_allowed(p_org, 'team', 'team.manage', true) then perform private.forbid(); end if;
  if not exists (select 1 from public.organization_memberships where organization_id = p_org and user_id = p_to and status = 'active') then
    perform private.fail('The new owner must be an active member.');
  end if;
  if 'leads' = any (p_entities) then
    update public.leads set owner_id = p_to where organization_id = p_org and owner_id = p_from and deleted_at is null;
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('leads', v_n);
  end if;
  if 'contacts' = any (p_entities) then
    update public.contacts set owner_id = p_to where organization_id = p_org and owner_id = p_from and deleted_at is null;
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('contacts', v_n);
  end if;
  if 'companies' = any (p_entities) then
    update public.companies set owner_id = p_to where organization_id = p_org and owner_id = p_from and deleted_at is null;
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('companies', v_n);
  end if;
  if 'deals' = any (p_entities) then
    update public.deals set owner_id = p_to where organization_id = p_org and owner_id = p_from and deleted_at is null;
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('deals', v_n);
  end if;
  if 'activities' = any (p_entities) then
    update public.activities set owner_id = p_to where organization_id = p_org and owner_id = p_from and status in ('open', 'in_progress');
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('activities', v_n);
  end if;
  perform private.log_audit('organization', p_org, 'records.reassigned', 'organization_memberships', null, null,
    jsonb_build_object('from', p_from, 'to', p_to, 'counts', v_counts));
  return v_counts;
end;
$$;

-- ---------------------------------------------------------------------------
-- Billing
-- ---------------------------------------------------------------------------

create or replace function private.refresh_invoice(p_invoice_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.billing_invoices i set
    subtotal = coalesce(t.subtotal, 0),
    discount_total = coalesce(t.discount_total, 0),
    tax_total = coalesce(t.tax_total, 0),
    total = coalesce(t.total, 0),
    amount_paid = coalesce((select sum(p.amount) from public.billing_payments p where p.invoice_id = i.id), 0),
    credit_total = coalesce((select sum(c.amount) from public.billing_credit_adjustments c where c.invoice_id = i.id), 0)
  from (
    select sum(line_subtotal) subtotal, sum(discount_amount) discount_total, sum(line_tax) tax_total, sum(line_total) total
    from public.billing_invoice_items where invoice_id = p_invoice_id
  ) t
  where i.id = p_invoice_id;

  update public.billing_invoices i set status = case
      when i.status in ('draft', 'void') then i.status
      when i.balance_due <= 0 then 'paid'
      when i.amount_paid + i.credit_total > 0 then 'partially_paid'
      when i.due_date < current_date then 'overdue'
      else 'issued' end
  where i.id = p_invoice_id;
end;
$$;

create or replace function public.save_invoice(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_status text;
  v_item jsonb;
  v_i int := 0;
  v_sub numeric;
  v_tax numeric;
begin
  if not private.has_platform_permission('billing.manage') then perform private.forbid(); end if;
  if v_id is null then
    insert into public.billing_invoices (organization_id, subscription_id, invoice_number, currency, issue_date, due_date, notes, created_by)
    values ((p ->> 'organization_id')::uuid, (p ->> 'subscription_id')::uuid,
            private.next_document_number('platform', 'invoice', 'AJX-INV'),
            coalesce(p ->> 'currency', 'AED'), coalesce((p ->> 'issue_date')::date, current_date),
            coalesce((p ->> 'due_date')::date, current_date + 14), p ->> 'notes', (select auth.uid()))
    returning id into v_id;
  else
    select status into v_status from public.billing_invoices where id = v_id for update;
    if v_status <> 'draft' then perform private.fail('Only draft invoices can be edited.'); end if;
    update public.billing_invoices set currency = coalesce(p ->> 'currency', currency),
      issue_date = coalesce((p ->> 'issue_date')::date, issue_date), due_date = coalesce((p ->> 'due_date')::date, due_date),
      notes = p ->> 'notes'
    where id = v_id;
    delete from public.billing_invoice_items where invoice_id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    v_i := v_i + 1;
    v_sub := round((v_item ->> 'quantity')::numeric * (v_item ->> 'unit_price')::numeric, 2);
    v_tax := round((v_sub - coalesce((v_item ->> 'discount_amount')::numeric, 0)) * coalesce((v_item ->> 'tax_rate')::numeric, 0) / 100, 2);
    insert into public.billing_invoice_items (invoice_id, description, quantity, unit_price, discount_amount, tax_rate, line_subtotal, line_tax, line_total, sort_order)
    values (v_id, v_item ->> 'description', (v_item ->> 'quantity')::numeric, (v_item ->> 'unit_price')::numeric,
            coalesce((v_item ->> 'discount_amount')::numeric, 0), coalesce((v_item ->> 'tax_rate')::numeric, 0),
            v_sub, v_tax, v_sub - coalesce((v_item ->> 'discount_amount')::numeric, 0) + v_tax, v_i);
  end loop;
  if v_i = 0 then perform private.fail('Add at least one invoice line.'); end if;

  perform private.refresh_invoice(v_id);
  if coalesce((p ->> 'issue')::boolean, false) then
    update public.billing_invoices set status = 'issued', issued_at = now() where id = v_id;
    perform private.refresh_invoice(v_id);
  end if;
  perform private.log_audit('platform', (p ->> 'organization_id')::uuid, 'invoice.saved', 'billing_invoices', v_id, null, null);
  return v_id;
end;
$$;

create or replace function public.set_invoice_status(p_invoice_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.billing_invoices%rowtype;
begin
  if not private.has_platform_permission('billing.manage') then perform private.forbid(); end if;
  select * into v_inv from public.billing_invoices where id = p_invoice_id for update;
  if not found then perform private.fail('Invoice not found.'); end if;
  if p_action = 'issue' then
    if v_inv.status <> 'draft' then perform private.fail('Only draft invoices can be issued.'); end if;
    update public.billing_invoices set status = 'issued', issued_at = now() where id = p_invoice_id;
    perform private.refresh_invoice(p_invoice_id);
  elsif p_action = 'void' then
    if v_inv.amount_paid > 0 then perform private.fail('Invoices with payments cannot be voided. Record a credit adjustment instead.'); end if;
    if coalesce(btrim(p_reason), '') = '' then perform private.fail('A reason is required.'); end if;
    update public.billing_invoices set status = 'void', voided_at = now(), void_reason = p_reason where id = p_invoice_id;
  else
    perform private.fail('Unknown invoice action.');
  end if;
  perform private.log_audit('platform', v_inv.organization_id, 'invoice.' || p_action, 'billing_invoices', p_invoice_id, p_reason, null);
end;
$$;

create or replace function public.record_invoice_payment(p_invoice_id uuid, p_amount numeric, p_method text, p_reference text, p_paid_on date, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.billing_invoices%rowtype;
begin
  if not private.has_platform_permission('billing.manage') then perform private.forbid(); end if;
  select * into v_inv from public.billing_invoices where id = p_invoice_id for update;
  if not found then perform private.fail('Invoice not found.'); end if;
  if v_inv.status in ('draft', 'void') then perform private.fail('Payments can only be recorded against issued invoices.'); end if;
  if p_amount <= 0 or p_amount > v_inv.balance_due then
    perform private.fail('Payment must be greater than zero and not exceed the balance due (' || v_inv.balance_due || ').');
  end if;
  insert into public.billing_payments (invoice_id, organization_id, amount, method, reference, paid_on, notes, recorded_by)
  values (p_invoice_id, v_inv.organization_id, p_amount, p_method, p_reference, coalesce(p_paid_on, current_date), p_notes, (select auth.uid()));
  perform private.refresh_invoice(p_invoice_id);
  perform private.log_audit('platform', v_inv.organization_id, 'invoice.payment_recorded', 'billing_invoices', p_invoice_id, null,
    jsonb_build_object('amount', p_amount, 'method', p_method));
end;
$$;

create or replace function public.add_invoice_credit(p_invoice_id uuid, p_amount numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.billing_invoices%rowtype;
begin
  if not private.has_platform_permission('billing.manage') then perform private.forbid(); end if;
  select * into v_inv from public.billing_invoices where id = p_invoice_id for update;
  if not found or v_inv.status in ('draft', 'void') then perform private.fail('Credits apply to issued invoices only.'); end if;
  if p_amount <= 0 or p_amount > v_inv.balance_due then perform private.fail('Credit cannot exceed the balance due.'); end if;
  insert into public.billing_credit_adjustments (invoice_id, organization_id, amount, reason, created_by)
  values (p_invoice_id, v_inv.organization_id, p_amount, p_reason, (select auth.uid()));
  perform private.refresh_invoice(p_invoice_id);
  perform private.log_audit('platform', v_inv.organization_id, 'invoice.credit_added', 'billing_invoices', p_invoice_id, p_reason, jsonb_build_object('amount', p_amount));
end;
$$;

-- ---------------------------------------------------------------------------
-- Support tickets and temporary access
-- ---------------------------------------------------------------------------

create or replace function public.create_support_ticket(p_org uuid, p_subject text, p_category text, p_priority text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not (private.is_org_member(p_org) or private.has_platform_permission('support.manage')) then perform private.forbid(); end if;
  insert into public.support_tickets (ticket_number, organization_id, subject, category, priority, created_by)
  values (private.next_document_number('platform', 'ticket', 'SUP'), p_org, btrim(p_subject), coalesce(p_category, 'general'),
          coalesce(p_priority, 'normal'), (select auth.uid()))
  returning id into v_id;
  insert into public.support_messages (ticket_id, author_id, body) values (v_id, (select auth.uid()), p_body);
  return v_id;
end;
$$;

create or replace function public.request_support_access(p_org uuid, p_ticket uuid, p_reason text, p_modules text[], p_hours int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
begin
  if not private.has_platform_permission('support.access_customer_data') then perform private.forbid(); end if;
  insert into public.support_access_grants (organization_id, ticket_id, requested_by, reason, module_scope, duration_hours)
  values (p_org, p_ticket, (select auth.uid()), btrim(p_reason), p_modules, p_hours)
  returning id into v_id;
  select coalesce(full_name, email::text) into v_name from public.profiles where id = (select auth.uid());
  perform private.notify_permission_holders(p_org, 'settings.manage', null, 'support.access_requested',
    'AJIX Support requests temporary access', coalesce(v_name, 'Support') || ': ' || btrim(p_reason), '/app/settings/support-access');
  perform private.log_audit('platform', p_org, 'support_access.requested', 'support_access_grants', v_id, p_reason,
    jsonb_build_object('modules', p_modules, 'hours', p_hours));
  return v_id;
end;
$$;

create or replace function public.decide_support_access(p_grant_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.support_access_grants%rowtype;
begin
  select * into v_g from public.support_access_grants where id = p_grant_id for update;
  if not found then perform private.fail('Request not found.'); end if;
  if not private.crm_allowed(v_g.organization_id, 'settings', 'settings.manage', false) then perform private.forbid(); end if;
  if v_g.status <> 'pending' then perform private.fail('This request has already been decided.'); end if;
  update public.support_access_grants set
    status = case when p_approve then 'approved' else 'denied' end,
    decided_by = (select auth.uid()), decided_at = now(),
    starts_at = case when p_approve then now() end,
    expires_at = case when p_approve then now() + make_interval(hours => v_g.duration_hours) end
  where id = p_grant_id;
  perform private.log_audit('organization', v_g.organization_id, case when p_approve then 'support_access.approved' else 'support_access.denied' end,
    'support_access_grants', p_grant_id, null, null);
end;
$$;

create or replace function public.revoke_support_access(p_grant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.support_access_grants%rowtype;
begin
  select * into v_g from public.support_access_grants where id = p_grant_id for update;
  if not found then perform private.fail('Grant not found.'); end if;
  if not (private.crm_allowed(v_g.organization_id, 'settings', 'settings.manage', false)
          or v_g.requested_by = (select auth.uid())
          or private.has_platform_permission('support.manage')) then
    perform private.forbid();
  end if;
  if v_g.status not in ('pending', 'approved') then perform private.fail('This grant is not active.'); end if;
  update public.support_access_grants set status = 'revoked', revoked_at = now() where id = p_grant_id;
  perform private.log_audit('organization', v_g.organization_id, 'support_access.revoked', 'support_access_grants', p_grant_id, null, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Background jobs (service role only)
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_job(p_type text, p_payload jsonb, p_org uuid default null, p_run_at timestamptz default now(), p_idempotency_key text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.background_jobs (type, payload, organization_id, run_at, idempotency_key)
  values (p_type, coalesce(p_payload, '{}'::jsonb), p_org, coalesce(p_run_at, now()), p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.claim_jobs(p_worker text, p_limit int default 10)
returns setof public.background_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.background_jobs j set status = 'running', locked_at = now(), locked_by = p_worker, attempts = j.attempts + 1
  where j.id in (
    select id from public.background_jobs
    where (status = 'queued' or status = 'failed' or (status = 'running' and locked_at < now() - interval '10 minutes'))
      and run_at <= now() and attempts < max_attempts
    order by run_at
    limit greatest(1, least(p_limit, 50))
    for update skip locked
  )
  returning j.*;
end;
$$;

create or replace function public.complete_job(p_job_id uuid, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.background_jobs set
    status = case when p_ok then 'succeeded' when attempts >= max_attempts then 'dead' else 'failed' end,
    last_error = case when p_ok then null else left(p_error, 2000) end,
    completed_at = case when p_ok then now() else null end,
    run_at = case when p_ok then run_at else now() + make_interval(secs => least(3600, 30 * power(2, attempts)::int)) end,
    locked_at = null, locked_by = null
  where id = p_job_id;
end;
$$;

create or replace function public.retry_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('integrations.manage') then perform private.forbid(); end if;
  update public.background_jobs set status = 'queued', attempts = 0, run_at = now(), last_error = null
  where id = p_job_id and status in ('failed', 'dead');
  if not found then perform private.fail('Only failed jobs can be retried.'); end if;
  perform private.log_audit('platform', null, 'job.retried', 'background_jobs', p_job_id, null, null);
end;
$$;

revoke execute on function public.enqueue_job(text, jsonb, uuid, timestamptz, text) from public, anon, authenticated;
revoke execute on function public.claim_jobs(text, int) from public, anon, authenticated;
revoke execute on function public.complete_job(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.enqueue_job(text, jsonb, uuid, timestamptz, text) to service_role;
grant execute on function public.claim_jobs(text, int) to service_role;
grant execute on function public.complete_job(uuid, boolean, text) to service_role;

-- ---------------------------------------------------------------------------
-- Scheduled maintenance (service role / cron only)
-- ---------------------------------------------------------------------------

create or replace function public.run_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb := '{}'::jsonb;
  v_n int;
  r record;
begin
  -- Scheduled package changes due
  for r in select s.* from public.subscriptions s
           where s.scheduled_change is not null and (s.scheduled_change ->> 'effective_at')::timestamptz <= now()
             and s.status in ('active', 'trialing', 'grace') loop
    update public.subscriptions set package_version_id = (r.scheduled_change ->> 'package_version_id')::uuid,
      price = coalesce((r.scheduled_change ->> 'price')::numeric, price), scheduled_change = null
    where id = r.id;
    perform private.ensure_module_activations(r.organization_id);
    insert into public.subscription_history (subscription_id, organization_id, event, from_status, to_status, details)
    values (r.id, r.organization_id, 'scheduled_change_applied', r.status, r.status, r.scheduled_change);
  end loop;

  -- Trials and periods that ended → grace (or expired when no grace)
  with moved as (
    update public.subscriptions s set
      status = case when s.grace_period_days > 0 then 'grace'::public.subscription_status else 'expired'::public.subscription_status end,
      grace_ends_at = case when s.grace_period_days > 0 then now() + make_interval(days => s.grace_period_days) else null end
    where (s.status = 'trialing' and s.trial_ends_at <= now())
       or (s.status = 'active' and s.billing_cycle <> 'custom' and s.current_period_end <= now())
    returning s.id, s.organization_id, s.status
  )
  insert into public.subscription_history (subscription_id, organization_id, event, to_status)
  select id, organization_id, 'period_ended', status from moved;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('subscriptions_period_ended', v_n);

  with expired as (
    update public.subscriptions s set status = 'expired'
    where s.status = 'grace' and s.grace_ends_at <= now()
    returning s.id, s.organization_id
  )
  insert into public.subscription_history (subscription_id, organization_id, event, from_status, to_status)
  select id, organization_id, 'grace_expired', 'grace', 'expired' from expired;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('subscriptions_expired', v_n);

  -- Renewal reminders 7 days ahead (once per period)
  insert into public.notifications (organization_id, user_id, type, title, body, link)
  select s.organization_id, m.user_id, 'subscription.renewal_reminder',
         'Subscription renews soon', 'Your subscription period ends on ' || to_char(s.current_period_end, 'YYYY-MM-DD') || '.', '/app/settings/subscription'
  from public.subscriptions s
  join public.organization_memberships m on m.organization_id = s.organization_id and m.status = 'active'
  join public.organization_roles r on r.id = m.role_id and r.is_superuser
  where s.status = 'active' and s.current_period_end between now() and now() + interval '7 days'
    and not exists (select 1 from public.notifications n where n.user_id = m.user_id and n.type = 'subscription.renewal_reminder'
                    and n.created_at > s.current_period_end - interval '8 days');

  -- Quotation validity expiry
  perform private.allow_workflow('quotation');
  with exp as (
    update public.quotations q set customer_status = 'expired'
    from public.quotation_versions v
    where v.id = q.current_version_id and q.customer_status = 'sent' and v.valid_until < current_date
    returning q.id, q.organization_id, q.current_version_id
  )
  insert into public.quotation_responses (organization_id, quotation_id, version_id, event, channel)
  select organization_id, id, current_version_id, 'expired', 'system' from exp;
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('quotations_expired', v_n);
  perform private.end_workflow('quotation');

  update public.support_access_grants set status = 'expired' where status = 'approved' and expires_at < now();
  update public.invitations set status = 'expired' where status = 'pending' and expires_at < now();
  update public.billing_invoices set status = 'overdue' where status in ('issued', 'partially_paid') and due_date < current_date and balance_due > 0;

  -- Overdue task notifications (once per task)
  insert into public.notifications (organization_id, user_id, type, title, body, link, data)
  select a.organization_id, a.owner_id, 'task.overdue', 'Overdue: ' || a.subject, null, '/app/activities', jsonb_build_object('activity_id', a.id)
  from public.activities a
  where a.status in ('open', 'in_progress') and a.due_at < now() and a.owner_id is not null and a.deleted_at is null
    and not exists (select 1 from public.notifications n where n.type = 'task.overdue' and n.data ->> 'activity_id' = a.id::text);
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('overdue_notifications', v_n);

  delete from public.rate_limits where window_start < now() - interval '1 day';
  return v_result;
end;
$$;
revoke execute on function public.run_maintenance() from public, anon, authenticated;
grant execute on function public.run_maintenance() to service_role;

-- Platform audit triggers
create trigger organizations_audit after insert or update or delete on public.organizations for each row execute function private.audit_row('platform', 'organizations');
create trigger subscriptions_audit after update on public.subscriptions for each row execute function private.audit_row('platform', 'subscriptions');
create trigger platform_users_audit after insert or update or delete on public.platform_users for each row execute function private.audit_row('platform', 'platform_users');
create trigger platform_role_permissions_audit after insert or delete on public.platform_role_permissions for each row execute function private.audit_row('platform', 'platform_role_permissions');
create trigger packages_audit after insert or update on public.packages for each row execute function private.audit_row('platform', 'packages');
create trigger package_versions_audit after insert or update on public.package_versions for each row execute function private.audit_row('platform', 'package_versions');
create trigger feature_flags_audit after insert or update on public.feature_flags for each row execute function private.audit_row('platform', 'feature_flags');
create trigger platform_settings_audit after insert or update on public.platform_settings for each row execute function private.audit_row('platform', 'platform_settings');

-- Keep at least one active Super Admin.
create or replace function private.guard_last_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.platform_roles r where r.id = old.role_id and r.key = 'super_admin')
     and (tg_op = 'DELETE' or new.status <> 'active' or new.role_id <> old.role_id)
     and not exists (
       select 1 from public.platform_users pu join public.platform_roles r on r.id = pu.role_id
       where r.key = 'super_admin' and pu.status = 'active' and pu.user_id <> old.user_id) then
    raise exception 'At least one active Super Admin is required.' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger platform_users_last_super_admin before update or delete on public.platform_users
  for each row execute function private.guard_last_super_admin();
