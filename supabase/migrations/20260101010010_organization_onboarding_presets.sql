-- Fixed onboarding presets, one atomic application per preset per workspace.
create table private.organization_onboarding_preset_uses (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  preset_key text not null check (preset_key in ('workspace_ready', 'admin_handover')),
  primary key (organization_id, preset_key)
);
alter table private.organization_onboarding_preset_uses enable row level security;
revoke all on private.organization_onboarding_preset_uses from public, anon, authenticated;

create function public.platform_apply_onboarding_preset(p_org uuid, p_key text, p_locale text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := auth.uid(); v_status public.org_status; v_labels text[];
begin
  if not private.has_platform_permission('organizations.read')
    or not private.has_platform_permission('organizations.manage')
    or coalesce((select auth.jwt())->>'aal','') <> 'aal2' then perform private.forbid(); end if;
  if p_locale not in ('en', 'ar') or p_locale is null then return 'error'; end if;
  v_labels := case p_key
    when 'workspace_ready' then case p_locale when 'ar' then array[
      'تحقق من تفاصيل مساحة العمل والإعدادات الإقليمية','راجع الباقة والوحدات المفعّلة','تأكد من أن مسؤول المؤسسة يستطيع تسجيل الدخول'
    ] else array[
      'Verify workspace details and regional settings','Review package and enabled modules','Confirm the organization admin can sign in'
    ] end
    when 'admin_handover' then case p_locale when 'ar' then array[
      'راجع أدوار الإدارة مع العميل','تأكد من أن العميل يعرف كيفية طلب الدعم','راجع البنود المتبقية قبل التسليم'
    ] else array[
      'Review administrator roles with the customer','Confirm the customer knows how to request support','Review outstanding items before handover'
    ] end end;
  if v_labels is null then return 'error'; end if;
  select status into v_status from public.organizations where id = p_org for update;
  if not found or v_status <> 'active' then return 'workspace'; end if;
  perform 1 from public.platform_users where user_id = v_actor and status = 'active' for share;
  if not found then perform private.forbid(); end if;
  if exists (select 1 from private.organization_onboarding_preset_uses where organization_id = p_org and preset_key = p_key)
    then return 'already'; end if;
  if (select count(*) from private.organization_onboarding_tasks where organization_id = p_org)
      + cardinality(v_labels) > 100 then return 'capacity'; end if;

  insert into private.organization_onboarding_preset_uses(organization_id, preset_key) values (p_org, p_key);
  insert into private.organization_onboarding_tasks (organization_id, label, assignee_id, status)
    select p_org, v_label, v_actor, 'open' from unnest(v_labels) as labels(v_label);
  perform private.log_audit('platform', p_org, 'organization.onboarding_preset_applied',
    'organization_onboarding_task', null, null, jsonb_build_object('preset_key', p_key, 'count', cardinality(v_labels)));
  return 'saved';
end;
$$;
revoke all on function public.platform_apply_onboarding_preset(uuid,text,text) from public, anon, authenticated;
grant execute on function public.platform_apply_onboarding_preset(uuid,text,text) to authenticated;


create or replace function public.platform_onboarding_tasks(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_staff jsonb;
begin
  if not private.has_platform_permission('organizations.read') then
    perform private.forbid();
  end if;
  if not exists (select 1 from public.organizations where id = p_org) then
    return null;
  end if;
  if private.has_platform_permission('organizations.manage') then
    select coalesce(jsonb_agg(jsonb_build_object('id', u.user_id, 'name', nullif(btrim(p.full_name), '')) order by p.full_name, u.user_id), '[]')
    into v_staff from public.platform_users u left join public.profiles p on p.id = u.user_id where u.status = 'active';
  end if;
  return jsonb_build_object('presetsAvailable', true, 'staff', v_staff, 'signoffs', (
    select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.signer_name, 'at', h.signed_at) order by h.signed_at desc, h.id desc), '[]')
    from (select id, signer_name, signed_at from private.organization_onboarding_signoffs
      where organization_id = p_org order by signed_at desc, id desc limit 10) h
  ), 'tasks', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'label', t.label, 'status', t.status, 'assignee', t.assignee_id,
      'assigneeName', nullif(btrim(p.full_name), ''), 'assigneeActive', coalesce(u.status = 'active', false)
    ) order by (t.status = 'done'), t.updated_at desc, t.id), '[]')
    from private.organization_onboarding_tasks t
    left join public.platform_users u on u.user_id = t.assignee_id
    left join public.profiles p on p.id = t.assignee_id
    where t.organization_id = p_org
  ));
end;
$$;
