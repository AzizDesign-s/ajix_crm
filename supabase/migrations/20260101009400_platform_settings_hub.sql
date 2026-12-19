-- Expose only named, sanitized platform settings. Keep other configuration private.
create or replace function public.platform_settings_read(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_value jsonb;
  v_manage boolean := private.has_platform_permission('settings.manage');
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  if p_key = 'feature_flags' then
    if not v_manage then perform private.forbid(); end if;
    return (
      select coalesce(jsonb_agg(jsonb_build_object('key',f.key,'description',f.description,'is_enabled',f.is_enabled) order by f.key),'[]'::jsonb)
      from public.feature_flags f
    );
  end if;
  if p_key not in ('identity','legal','localization','billing_defaults','security','subscriptions','storage','maintenance') or p_key is null then
    raise exception 'Unknown settings group' using errcode = '22023';
  end if;
  if not v_manage and p_key not in ('identity','legal')
    and not (p_key = 'localization' and private.has_platform_permission('organizations.manage'))
    and not (p_key = 'billing_defaults' and private.has_platform_permission('billing.manage')) then
    perform private.forbid();
  end if;
  select value into v_value from public.platform_settings where key = p_key;
  if p_key = 'identity' then
    if not v_manage then return jsonb_build_object('name', left(v_value ->> 'name', 80)); end if;
    return jsonb_build_object('name',left(v_value ->> 'name',80),'company',left(v_value ->> 'company',120),
      'website',left(v_value ->> 'website',300),'support_email',left(v_value ->> 'support_email',254),'trn',left(v_value ->> 'trn',40));
  elsif p_key = 'legal' then
    return jsonb_build_object('terms_url',left(v_value ->> 'terms_url',300),'privacy_url',left(v_value ->> 'privacy_url',300),'dpa_url',left(v_value ->> 'dpa_url',300));
  elsif p_key = 'localization' then
    return jsonb_build_object('default_currency',v_value ->> 'default_currency',
      'default_timezone',v_value ->> 'default_timezone','default_locale',v_value ->> 'default_locale');
  elsif p_key = 'billing_defaults' then
    return jsonb_build_object('invoice_due_days',v_value -> 'invoice_due_days');
  elsif p_key = 'security' then
    return jsonb_build_object('platform_mfa_required',v_value -> 'platform_mfa_required','password_min_length',v_value -> 'password_min_length','session_timeout_minutes',v_value -> 'session_timeout_minutes');
  elsif p_key = 'subscriptions' then
    return jsonb_build_object('default_grace_period_days',v_value -> 'default_grace_period_days','renewal_reminder_days',v_value -> 'renewal_reminder_days');
  elsif p_key = 'storage' then
    return jsonb_build_object('max_file_size_mb',v_value -> 'max_file_size_mb');
  end if;
  return jsonb_build_object('enabled',v_value -> 'enabled');
end
$$;

create or replace function public.platform_settings_patch(p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  field text;
  allowed text[];
  val text;
begin
  if not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  if jsonb_typeof(p_changes) is distinct from 'object' or p_changes = '{}'::jsonb
    or length(p_changes::text) > 3500 then
    raise exception 'Invalid settings payload' using errcode = '22023';
  end if;
  for k,v in select key,value from jsonb_each(p_changes) loop
    allowed := case k
      when 'identity' then array['name','company','website','support_email','trn']
      when 'legal' then array['terms_url','privacy_url','dpa_url']
      when 'localization' then array['default_currency','default_timezone','default_locale']
      when 'billing_defaults' then array['invoice_due_days']
      else null end;
    if allowed is null or jsonb_typeof(v) is distinct from 'object' or v = '{}'::jsonb
      or exists (select 1 from jsonb_object_keys(v) as prop where not prop = any(allowed)) then
      raise exception 'Unsupported settings fields' using errcode = '22023';
    end if;
    for field,val in select key,value from jsonb_each_text(v) loop
      if val is null or (k <> 'billing_defaults' and jsonb_typeof(v -> field) <> 'string') or length(val) > 300 then
        raise exception 'Invalid settings value' using errcode = '22023';
      end if;
      if (field = 'name' and (length(btrim(val)) < 2 or length(val) > 80))
      or (field = 'company' and (length(btrim(val)) < 2 or length(val) > 120))
      or (field = 'trn' and length(val) > 40)
      or (field = 'support_email' and val <> '' and (length(val) > 254 or val !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'))
      or (field in ('website','terms_url','privacy_url','dpa_url') and val <> '' and val !~ '^https://[^[:space:]]+$')
      or (field = 'default_locale' and val not in ('en','ar'))
      or (field = 'default_currency' and val not in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR'))
      or (field = 'default_timezone' and val not in ('Asia/Dubai','Asia/Riyadh','Asia/Qatar','Asia/Kuwait','Asia/Bahrain','Asia/Muscat','Asia/Kolkata','Europe/London','Europe/Berlin','America/New_York','UTC')) then
        raise exception 'Invalid settings value' using errcode = '22023';
      end if;
      if field = 'invoice_due_days' then
        if jsonb_typeof(v -> field) <> 'number' or val !~ '^[0-9]{1,3}$' then
          raise exception 'Invoice terms must be whole days' using errcode = '22023';
        end if;
        if val::int not between 1 and 365 then raise exception 'Invoice terms outside supported range' using errcode = '22023'; end if;
      end if;
    end loop;
    insert into public.platform_settings(key,value,updated_by) values(k,v,auth.uid())
    on conflict(key) do update set value=public.platform_settings.value || excluded.value, updated_by=excluded.updated_by;
    perform private.log_audit('platform',null,'platform_setting.updated','platform_settings',null,k,
      jsonb_build_object('fields',(select jsonb_agg(prop) from jsonb_object_keys(v) as prop)));
  end loop;
end
$$;

revoke execute on function public.platform_settings_read(text),public.platform_settings_patch(jsonb) from public,anon;
grant execute on function public.platform_settings_read(text),public.platform_settings_patch(jsonb) to authenticated;
-- PDF generation uses this server-only role for the public issuer identity after checking invoice access.
grant select (key,value) on public.platform_settings to service_role;
