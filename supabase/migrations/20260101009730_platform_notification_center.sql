-- A bounded, self-only platform inbox test. No provider calls, no custom content or recipients.
create or replace function public.create_platform_inbox_test(p_locale text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if not private.is_platform_user() then perform private.forbid(); end if;
  if p_locale is null or p_locale not in ('en', 'ar') then perform private.fail('Unsupported locale.'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 730));
  if (
    select count(*) from public.notifications
    where user_id=v_user and organization_id is null and type='platform.inbox_test'
    and created_at > now() - interval '1 minute'
  ) > 0 then perform private.fail('Wait one minute before sending another test.'); end if;
  if (
    select count(*) from public.notifications
    where user_id=v_user and organization_id is null and type='platform.inbox_test'
    and created_at > now() - interval '1 day'
  ) >= 5 then perform private.fail('The daily in-app test limit has been reached.'); end if;
  insert into public.notifications(user_id, organization_id, type, title, body, link)
  values(
    v_user, null, 'platform.inbox_test',
    case when p_locale='ar' then 'إشعار تجريبي من AJIX' else 'AJIX test notification' end,
    case when p_locale='ar' then 'يظهر هذا الاختبار في صندوق إشعارات المنصة الخاص بك فقط. لم يُرسل أي بريد إلكتروني.'
    else 'This test appears only in your Platform inbox. No email was sent.' end,
    '/admin/notifications'
  ) returning id into v_id;
  return v_id;
end;
$$;

-- Read-only, scoped template catalog. Deliberately not a broad table grant or send API.
create or replace function public.list_platform_notification_templates()
returns table(template_key text, locale text, subject text, body text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_platform_permission('settings.manage') then perform private.forbid(); end if;
  return query select n.key, n.locale, n.subject, n.body
    from public.notification_templates n
    where n.channel='email' and n.locale in ('en','ar') and n.key in ('invitation','quotation')
    order by n.key, n.locale;
end;
$$;

revoke execute on function public.create_platform_inbox_test(text), public.list_platform_notification_templates()
  from public, anon, authenticated;
grant execute on function public.create_platform_inbox_test(text), public.list_platform_notification_templates()
  to authenticated;
