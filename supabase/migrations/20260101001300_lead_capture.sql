-- Lead capture from public web forms and Meta Lead Ads.
-- These run with the service role from server routes after signature /
-- origin / rate-limit checks. They never trust caller-supplied organization
-- ids: web forms resolve the organization from the form's public key, and
-- Meta deliveries from the connected page id.

-- Organization may accept new data (mirrors private.org_access_level without a user).
create or replace function private.org_accepts_writes(p_org uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status public.org_status;
  v_sub public.subscriptions%rowtype;
begin
  select o.status into v_status from public.organizations o where o.id = p_org;
  if v_status is distinct from 'active' then return false; end if;
  select s.* into v_sub from public.subscriptions s where s.organization_id = p_org
  order by (s.status in ('trialing', 'active', 'grace', 'suspended')) desc, s.created_at desc limit 1;
  if not found then return false; end if;
  return (v_sub.status = 'active')
      or (v_sub.status = 'trialing' and (v_sub.trial_ends_at is null or v_sub.trial_ends_at > now()))
      or (v_sub.status = 'grace' and (v_sub.grace_ends_at is null or v_sub.grace_ends_at > now()));
end;
$$;

create or replace function private.capture_lead_row(
  p_org uuid, p_source_key text, p_data jsonb, p_owner uuid, p_campaign uuid, p_external_source text, p_external_ref text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_first text := nullif(btrim(coalesce(p_data ->> 'first_name', '')), '');
  v_last text := nullif(btrim(coalesce(p_data ->> 'last_name', '')), '');
  v_full text := nullif(btrim(coalesce(p_data ->> 'full_name', '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_data ->> 'email', ''))), '');
  v_phone text := nullif(btrim(coalesce(p_data ->> 'phone', '')), '');
  v_owner uuid;
  v_source uuid;
begin
  if v_first is null and v_full is not null then
    v_first := split_part(v_full, ' ', 1);
    v_last := nullif(btrim(substr(v_full, length(v_first) + 1)), '');
  end if;
  if v_first is null then v_first := coalesce(split_part(v_email, '@', 1), v_phone, 'Unknown'); end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v_email := null; end if;
  if v_email is null and v_phone is null then perform private.fail('An email address or phone number is required.'); end if;

  -- Owner must be an active member; otherwise fall back to the organization owner.
  select m.user_id into v_owner from public.organization_memberships m
  where m.organization_id = p_org and m.user_id = p_owner and m.status = 'active';
  if v_owner is null then
    select o.owner_user_id into v_owner from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id and m.user_id = o.owner_user_id and m.status = 'active'
    where o.id = p_org;
  end if;
  select s.id into v_source from public.lead_sources s where s.organization_id = p_org and s.key = p_source_key;

  if p_external_ref is not null then
    select l.id into v_id from public.leads l
    where l.organization_id = p_org and l.external_source = p_external_source and l.external_ref = p_external_ref;
    if v_id is not null then return v_id; end if; -- idempotent replay
  end if;

  insert into public.leads (organization_id, first_name, last_name, email, phone, company_name, job_title, city,
                            description, utm, source_id, campaign_id, owner_id, created_by, external_source, external_ref)
  values (p_org, left(v_first, 100), left(v_last, 100), v_email, left(v_phone, 40),
          left(nullif(btrim(coalesce(p_data ->> 'company_name', '')), ''), 160),
          left(nullif(btrim(coalesce(p_data ->> 'job_title', '')), ''), 120),
          left(nullif(btrim(coalesce(p_data ->> 'city', '')), ''), 100),
          left(nullif(btrim(coalesce(p_data ->> 'message', '')), ''), 5000),
          coalesce(p_data -> 'utm', '{}'::jsonb),
          v_source,
          (select c.id from public.campaigns c where c.organization_id = p_org and c.id = p_campaign),
          v_owner, null, p_external_source, p_external_ref)
  returning id into v_id;

  if v_owner is not null then
    insert into public.notifications (organization_id, user_id, type, title, body, link)
    values (p_org, v_owner, 'lead.captured', 'New lead: ' || btrim(v_first || ' ' || coalesce(v_last, '')),
            'Captured from ' || coalesce(p_source_key, 'an external source'), '/app/leads/' || v_id);
  end if;
  return v_id;
end;
$$;

-- Web form submission. Returns the success message on success.
create or replace function public.capture_web_form_lead(p_public_key text, p_origin text, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form public.web_forms%rowtype;
  v_id uuid;
begin
  select * into v_form from public.web_forms f where f.public_key = p_public_key and f.is_active;
  if not found then perform private.fail('This form is not available.'); end if;
  if cardinality(v_form.allowed_origins) > 0 and (p_origin is null or not (p_origin = any (v_form.allowed_origins))) then
    perform private.fail('This website is not allowed to submit to the form.');
  end if;
  if not private.org_accepts_writes(v_form.organization_id) or not private.module_enabled(v_form.organization_id, 'marketing') then
    perform private.fail('This form is not available.');
  end if;
  v_id := private.capture_lead_row(v_form.organization_id, 'website', p_data, v_form.default_owner_id, v_form.campaign_id, null, null);
  update public.web_forms set submissions_count = submissions_count + 1 where id = v_form.id;
  return jsonb_build_object('lead_id', v_id, 'message', v_form.success_message, 'allowed_origins', to_jsonb(v_form.allowed_origins));
end;
$$;

-- Allowed origins for CORS preflight (no data is created).
create or replace function public.web_form_origins(p_public_key text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select f.allowed_origins from public.web_forms f where f.public_key = p_public_key and f.is_active
$$;

-- Meta Lead Ads: record the delivery idempotently, resolve the page connection.
create or replace function public.register_meta_lead_event(p_event_id text, p_page_id text, p_form_id text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conn public.meta_page_connections%rowtype;
  v_event uuid;
begin
  select * into v_conn from public.meta_page_connections c
  where c.page_id = p_page_id and c.is_active
    and (cardinality(c.form_ids) = 0 or p_form_id = any (c.form_ids))
  order by c.created_at limit 1;

  insert into public.webhook_events (provider, event_id, organization_id, signature_valid, status, payload)
  values ('meta', p_event_id, v_conn.organization_id, true, case when v_conn.id is null then 'rejected' else 'received' end, p_payload)
  on conflict (provider, event_id) do nothing
  returning id into v_event;

  if v_event is null then
    return jsonb_build_object('duplicate', true);
  end if;
  if v_conn.id is null then
    update public.webhook_events set error = 'No active page connection for this page/form' where id = v_event;
    return jsonb_build_object('duplicate', false, 'event_id', v_event, 'connected', false);
  end if;
  return jsonb_build_object('duplicate', false, 'event_id', v_event, 'connected', true, 'organization_id', v_conn.organization_id,
    'connection_id', v_conn.id, 'token', v_conn.access_token_ciphertext, 'owner_id', v_conn.default_owner_id, 'campaign_id', v_conn.campaign_id);
end;
$$;

create or replace function public.complete_meta_lead_event(p_event uuid, p_connection uuid, p_leadgen_id text, p_data jsonb, p_error text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conn public.meta_page_connections%rowtype;
  v_id uuid;
begin
  if p_error is not null then
    update public.webhook_events set status = 'failed', error = left(p_error, 500), attempts = attempts + 1, processed_at = now() where id = p_event;
    return null;
  end if;
  select * into v_conn from public.meta_page_connections where id = p_connection;
  if not found or not private.org_accepts_writes(v_conn.organization_id) or not private.module_enabled(v_conn.organization_id, 'marketing') then
    update public.webhook_events set status = 'rejected', error = 'Organization is not accepting leads', processed_at = now() where id = p_event;
    return null;
  end if;
  v_id := private.capture_lead_row(v_conn.organization_id, 'meta_ads', p_data, v_conn.default_owner_id, v_conn.campaign_id, 'meta_lead_ads', p_leadgen_id);
  update public.webhook_events set status = 'processed', processed_at = now(), attempts = attempts + 1 where id = p_event;
  update public.integration_configurations set last_event_at = now(), status = 'active'
  where organization_id = v_conn.organization_id and provider = 'meta_lead_ads';
  return v_id;
end;
$$;

revoke execute on function private.org_accepts_writes(uuid) from public, anon, authenticated;
revoke execute on function private.capture_lead_row(uuid, text, jsonb, uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.capture_web_form_lead(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.web_form_origins(text) from public, anon, authenticated;
revoke execute on function public.register_meta_lead_event(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.complete_meta_lead_event(uuid, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.capture_web_form_lead(text, text, jsonb) to service_role;
grant execute on function public.web_form_origins(text) to service_role;
grant execute on function public.register_meta_lead_event(text, text, text, jsonb) to service_role;
grant execute on function public.complete_meta_lead_event(uuid, uuid, text, jsonb, text) to service_role;
