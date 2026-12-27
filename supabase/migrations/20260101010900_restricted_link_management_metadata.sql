-- Platform metadata never includes a raw recipient, token or token hash.
create function public.restricted_link_management_metadata(p_org uuid,p_subscription uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype;
begin
  perform private.require_restricted_capacity_review();
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org
    and status in ('active','trialing','grace','suspended');
  if not found then return null; end if;
  return jsonb_build_object('version',s.package_version_id,
    'roles',coalesce((select jsonb_agg(to_jsonb(r) order by lower(r.name),r.id)
      from (select id,name from public.organization_roles where organization_id=p_org
        and not is_superuser and rank<100 order by lower(name),id limit 100) r),'[]'::jsonb),
    'links',coalesce((select jsonb_agg(to_jsonb(i) order by (i.state='pending') desc,i.created_at desc,i.id)
      from (select l.id,l.license_key,r.name as role_name,left(split_part(l.email,'@',1),1)||'***@***' as recipient_hint,
          l.created_at,l.expires_at,case when l.status<>'pending' then l.status
            when l.expires_at<=statement_timestamp() then 'expired'
            when l.package_version_id<>s.package_version_id or not exists(
              select 1 from private.subscription_restricted_capacity_approvals a where a.subscription_id=s.id
                and a.package_version_id=s.package_version_id and a.license_key=l.license_key and a.is_current
                and a.approved_at=l.approved_at and a.contract=private.restricted_capacity_contract(s)
            ) then 'stale' else 'pending' end as state
          from private.restricted_license_invites l join public.organization_roles r on r.organization_id=l.organization_id and r.id=l.role_id
          where l.organization_id=p_org and l.subscription_id=s.id
          order by (l.status='pending' and l.expires_at>statement_timestamp()) desc,l.created_at desc,l.id limit 40) i),'[]'::jsonb));
end;
$$;

create function public.preview_restricted_link_issue(p_org uuid,p_subscription uuid,p_version uuid,p_role uuid,p_license text,p_allow_status_update boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; estimate jsonb; v_approval timestamptz; v_limit integer; v_reserved bigint; v_active bigint;
begin
  perform private.require_restricted_capacity_review();
  select * into s from public.subscriptions where id=p_subscription and organization_id=p_org and package_version_id=p_version;
  if not found then return jsonb_build_object('status','conflict'); end if;
  estimate:=public.preview_restricted_invitation(p_org,p_subscription,p_role,p_license,p_allow_status_update);
  if estimate->>'status' not in ('requires_invitation_lifecycle','over_capacity') then
    return jsonb_build_object('status',estimate->>'status'); end if;
  select a.approved_at,a.quantity into v_approval,v_limit
    from private.subscription_restricted_capacity_approvals a
    join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
    join private.restricted_license_launch_review l using(subscription_id,package_version_id,license_key)
    where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=p_license
      and a.is_current and a.quantity=p.quantity and a.contract=private.restricted_capacity_contract(s)
      and l.armed and l.approved_at=a.approved_at and l.approved_quantity=a.quantity and l.contract=a.contract;
  if not found then return jsonb_build_object('status','not_approved'); end if;
  v_reserved:=private.count_restricted_invite_reservations(p_org,s.id,s.package_version_id,p_license,v_approval);
  v_active:=(estimate->>'active_members')::bigint;
  return jsonb_build_object('status',case when v_active+v_reserved>=v_limit then 'over_capacity' else 'ready' end,
    'approval',v_approval,'capacity',v_limit,'active',v_active,'reserved',v_reserved);
end;
$$;
revoke all on function public.restricted_link_management_metadata(uuid,uuid),
  public.preview_restricted_link_issue(uuid,uuid,uuid,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.restricted_link_management_metadata(uuid,uuid),
  public.preview_restricted_link_issue(uuid,uuid,uuid,uuid,text,boolean) to authenticated;
