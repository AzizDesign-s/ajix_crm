-- Rank the complete, currently authorized active Full cohort before limiting output.
-- Keep the dashboard's selected interval and current owner attribution; never mix currencies.
create function private.workspace_ranked_deal_leaderboard(p_org uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  scope public.record_scope;
  actor_team uuid;
  curr text;
  rows jsonb;
  unavailable constant jsonb := '{"available":false,"scope":null,"rows":[]}'::jsonb;
begin
  if actor is null or p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to<p_from or p_to-p_from>interval '366 days'
    or not coalesce(private.crm_allowed(p_org,'dashboard','dashboard.read',false),false)
    or not coalesce(private.crm_allowed(p_org,'deals','deals.read',false),false)
    then return unavailable; end if;
  select m.team_id,btrim(o.currency) into actor_team,curr
    from public.organization_memberships m join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_org and m.user_id=actor and m.status='active' and m.license_key='full';
  if not found then return unavailable; end if;
  scope:=private.permission_scope(p_org,'deals.read');
  if scope is null or scope not in ('team','all') or (scope='team' and actor_team is null)
    then return unavailable; end if;
  if exists(select 1 from unnest(array['owner_id','status','won_at','value','currency']) f(field)
      where private.workspace_field_visible(p_org,'deal',f.field) is not true)
    or not coalesce(private.workspace_field_visible(p_org,'profile','full_name'),false)
    or not coalesce(private.workspace_field_visible(p_org,'employee','full_name'),false)
    then return unavailable; end if;

  -- Do not rank a partial cohort. The currently active Full workspace members
  -- must all be authorized by the actual deal scope, not a hierarchy or role name.
  if exists(select 1 from public.organization_memberships member
      where member.organization_id=p_org and member.status='active' and member.license_key='full'
        and (scope='all' or member.team_id=actor_team)
        and (not coalesce(private.crm_can(p_org,'deals','deals.read',member.user_id,false),false)
          or (member.user_id<>actor and not coalesce(private.shares_active_membership_with_profile(member.user_id),false))))
    then return unavailable; end if;

  with totals as (
    select member.user_id as owner_id, coalesce(nullif(btrim(pr.full_name),''),'') as name,
      count(*) as won_count, sum(d.value) as won_value
    from public.organization_memberships member
    join public.deals d on d.organization_id=member.organization_id and d.owner_id=member.user_id
    left join public.profiles pr on pr.id=member.user_id
    where member.organization_id=p_org and member.status='active' and member.license_key='full'
      and (scope='all' or member.team_id=actor_team)
      and d.deleted_at is null and d.status='won' and d.currency=curr
      and d.won_at>=p_from and d.won_at<=least(p_to,statement_timestamp())
      and private.crm_can(p_org,'deals','deals.read',d.owner_id,false)
    group by member.user_id,pr.full_name
  ), ranked as (
    select totals.*,dense_rank() over(order by won_value desc) as rank
    from totals
  )
  select coalesce(jsonb_agg(jsonb_build_object('owner_id',r.owner_id,'name',r.name,'won_count',r.won_count,
    'won_value',r.won_value::text,'rank',r.rank) order by r.rank,r.owner_id),'[]'::jsonb) into rows
  from (select * from ranked order by rank,owner_id limit 10) r;
  return jsonb_build_object('available',true,'scope',scope,'rows',rows);
end; $$;
revoke all on function private.workspace_ranked_deal_leaderboard(uuid,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;

-- Preserve the latest field-projected dashboard in its entirety; replace only
-- the old unsorted-limit metric. The original function cannot be called directly.
alter function public.crm_dashboard(uuid,timestamptz,timestamptz) set schema private;
alter function private.crm_dashboard(uuid,timestamptz,timestamptz) rename to crm_dashboard_unranked;
revoke all on function private.crm_dashboard_unranked(uuid,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;
create function public.crm_dashboard(p_org uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; leaderboard jsonb;
begin
  result:=private.crm_dashboard_unranked(p_org,p_from,p_to);
  if result is null then return null; end if;
  leaderboard:=private.workspace_ranked_deal_leaderboard(p_org,p_from,p_to);
  return result || jsonb_build_object('leaderboard',leaderboard->'rows',
    'leaderboard_available',leaderboard->'available','leaderboard_scope',leaderboard->'scope');
end; $$;
revoke all on function public.crm_dashboard(uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.crm_dashboard(uuid,timestamptz,timestamptz) to authenticated;
