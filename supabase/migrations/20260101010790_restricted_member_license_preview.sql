-- Localized UI consumes safe IDs, names and eligibility codes only; all writes still
-- go through the fenced, audited 10710 transition and recheck current state.
create function private.restricted_member_work_blocked(p_org uuid,p_user uuid,p_next text,p_can_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.leads t join public.lead_statuses ls on ls.organization_id=t.organization_id and ls.id=t.status_id
      where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null and ls.category not in ('converted','unqualified'))
    or exists(select 1 from public.deals t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null and t.status='open')
    or exists(select 1 from public.quotations t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null
      and t.internal_status<>'rejected' and t.customer_status in ('not_sent','sent'))
    or exists(select 1 from public.contacts t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null)
    or exists(select 1 from public.companies t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null)
    or exists(select 1 from public.products t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null and t.status='active')
    or exists(select 1 from public.activities t where t.organization_id=p_org and t.owner_id=p_user and t.deleted_at is null
      and t.status in ('open','in_progress') and not(p_next='lite' and p_can_write and t.type='task'))
$$;

create function public.list_restricted_member_choices(p_org uuid,p_subscription uuid,p_search text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_search text:=lower(left(btrim(coalesce(p_search,'')),80));
begin
  perform private.require_restricted_capacity_review();
  if not exists(select 1 from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('trialing','active','grace','suspended')) then return null; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by (x.license_key='full'),lower(x.name),x.id),'[]'::jsonb)
    from (
      select m.id,coalesce(nullif(btrim(p.full_name),''),'') name,m.license_key
      from public.organization_memberships m
      join public.organizations o on o.id=m.organization_id
      join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
      left join public.profiles p on p.id=m.user_id
      where m.organization_id=p_org and m.status='active' and m.user_id is distinct from o.owner_user_id
        and m.user_id is distinct from (select auth.uid()) and not r.is_superuser and r.rank<100
        and (v_search='' or strpos(lower(coalesce(p.full_name,'')),v_search)>0)
      order by (m.license_key='full'),lower(coalesce(p.full_name,'')),m.id limit 100
    ) x);
end;
$$;

create function public.preview_restricted_member_change(
  p_org uuid,p_subscription uuid,p_membership uuid,p_expected_license text,p_next text,p_allow_status_update boolean
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s public.subscriptions%rowtype; o public.organizations%rowtype; m public.organization_memberships%rowtype;
  r public.organization_roles%rowtype; v_approval timestamptz; v_capacity integer; v_full integer;
  v_runtime boolean; v_used bigint; v_email text;
begin
  perform private.require_restricted_capacity_review();
  if p_next is null or p_next not in ('full','lite','billing','revoke') or p_expected_license is null
    or p_expected_license not in ('full','lite','billing') or p_expected_license=p_next
    or p_allow_status_update is null or (p_allow_status_update and p_next<>'lite')
    or (p_expected_license<>'full' and p_next in ('lite','billing'))
    or (p_expected_license='full' and p_next='revoke')
  then return jsonb_build_object('status','unavailable'); end if;
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('trialing','active','grace','suspended');
  if not found then return jsonb_build_object('status','unavailable'); end if;
  select * into o from public.organizations where id=p_org;
  select * into m from public.organization_memberships where id=p_membership and organization_id=p_org and status='active';
  if not found or m.license_key<>p_expected_license then return jsonb_build_object('status','conflict'); end if;
  select * into r from public.organization_roles where id=m.role_id and organization_id=p_org;
  if not found or r.is_superuser or r.rank>=100 or m.user_id=o.owner_user_id or m.user_id=(select auth.uid())
    then return jsonb_build_object('status','protected_member'); end if;
  select enabled into v_runtime from private.restricted_license_runtime where singleton;
  if p_next in ('lite','billing') then
    if not coalesce(v_runtime,false) then return jsonb_build_object('status','launch_disabled'); end if;
    if o.status<>'active' or (s.status='active'
      or (s.status='trialing' and (s.trial_ends_at is null or s.trial_ends_at>statement_timestamp()))
      or (s.status='grace' and (s.grace_ends_at is null or s.grace_ends_at>statement_timestamp()))) is not true
      then return jsonb_build_object('status','unavailable'); end if;
    select a.approved_at,a.quantity into v_approval,v_capacity
      from private.subscription_restricted_capacity_approvals a
      join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
      join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
      where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_next
        and a.is_current and a.contract=private.restricted_capacity_contract(s) and a.quantity=p.quantity
        and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract;
    if not found then return jsonb_build_object('status','not_approved'); end if;
    if (select count(*) from public.organization_memberships
      where organization_id=p_org and status='active' and license_key=p_next)>=v_capacity
      then return jsonb_build_object('status','over_capacity'); end if;
    if p_next='lite' and (not private.module_enabled(p_org,'activities')
      or not exists(select 1 from public.role_permissions where role_id=r.id and organization_id=p_org and permission_key='activities.read')
      or (p_allow_status_update and not exists(select 1 from public.role_permissions
        where role_id=r.id and organization_id=p_org and permission_key='activities.update')))
      then return jsonb_build_object('status','missing_permission'); end if;
  elsif p_next='full' then
    if o.status<>'active' or s.status not in ('active','trialing','grace') then return jsonb_build_object('status','unavailable'); end if;
    v_full:=private.workspace_effective_full_limit(p_org);
    if v_full is not null then
      select lower(email) into v_email from auth.users where id=m.user_id;
      select (select count(*) from public.organization_memberships where organization_id=p_org and status='active' and license_key='full') +
        (select count(distinct lower(i.email::text)) from public.invitations i
          where i.organization_id=p_org and i.kind='organization' and i.status='pending' and i.license_key='full'
            and i.expires_at>statement_timestamp() and lower(i.email::text) is distinct from v_email
            and not exists(select 1 from public.organization_memberships mm join auth.users u on mm.user_id=u.id
              where mm.organization_id=p_org and mm.status='active' and mm.license_key='full' and lower(u.email)=lower(i.email::text)))
        into v_used;
      if v_used>=v_full then return jsonb_build_object('status','over_capacity'); end if;
    end if;
  end if;
  if p_next<>'full' and private.restricted_member_work_blocked(p_org,m.user_id,p_next,p_allow_status_update)
    then return jsonb_build_object('status','work_reassignment_required'); end if;
  return jsonb_build_object('status','ready','approval',v_approval);
end;
$$;
revoke all on function private.restricted_member_work_blocked(uuid,uuid,text,boolean),
   public.list_restricted_member_choices(uuid,uuid,text),public.preview_restricted_member_change(uuid,uuid,uuid,text,text,boolean)
   from public,anon,authenticated,service_role;
grant execute on function public.list_restricted_member_choices(uuid,uuid,text),
   public.preview_restricted_member_change(uuid,uuid,uuid,text,text,boolean) to authenticated;
