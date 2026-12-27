-- Read-only organization-owner pool summary. Approved review quantities are not a commercial activation.
create function public.workspace_restricted_seat_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; kind text; approved int; approval timestamptz; armed boolean; runtime boolean; active_count bigint; reserved_count bigint; available bigint; over_limit bigint; expiry timestamptz; rows jsonb:='[]'::jsonb;
begin
 perform private.require_workspace_restricted_request(p_org,false);
 select * into s from public.subscriptions where id=private.current_restricted_invitation_subscription(p_org) and organization_id=p_org;
 runtime:=exists(select 1 from private.restricted_license_runtime where singleton and enabled);
 if s.id is not null then expiry:=case when s.status='trialing' then s.trial_ends_at when s.status='grace' then s.grace_ends_at when s.billing_cycle<>'custom' then s.current_period_end else null end; end if;
 foreach kind in array array['lite','billing'] loop
   approved:=null;approval:=null;armed:=false;reserved_count:=null;available:=null;over_limit:=null;
   select count(*) into active_count from public.organization_memberships where organization_id=p_org and status='active' and license_key=kind;
   if s.id is not null then
     select a.quantity,a.approved_at into approved,approval from private.subscription_restricted_capacity_approvals a
       join private.subscription_restricted_capacity p using(subscription_id,package_version_id,license_key)
       where a.subscription_id=s.id and a.package_version_id=s.package_version_id and a.license_key=kind and a.is_current
         and a.quantity=p.quantity and a.contract=private.restricted_capacity_contract(s);
     if found then
       armed:=exists(select 1 from private.restricted_license_launch_review l where l.subscription_id=s.id and l.package_version_id=s.package_version_id and l.license_key=kind and l.armed and l.approved_at=approval and l.approved_quantity=approved and l.contract=private.restricted_capacity_contract(s));
       reserved_count:=private.count_restricted_invite_reservations(p_org,s.id,s.package_version_id,kind,approval);
       over_limit:=greatest(0,active_count+reserved_count-approved);
       if runtime and armed then available:=greatest(0,approved-active_count-reserved_count); end if;
     end if;
   end if;
   rows:=rows||jsonb_build_array(jsonb_build_object('license',kind,'approved',approved,'active',active_count,'reserved',reserved_count,'available',available,'over_limit',over_limit,'armed',armed));
 end loop;
 return jsonb_build_object('runtime_enabled',runtime,'eligible_subscription',s.id is not null,'expiry',expiry,'pools',rows);
end; $$;
revoke all on function public.workspace_restricted_seat_summary(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_restricted_seat_summary(uuid) to authenticated;
