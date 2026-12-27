-- Same authorized won-deal cohort as the dashboard period. Monetary averages never mix currencies.
create function public.workspace_dashboard_deal_averages(p_org uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_currency text; v_size_count bigint; v_size numeric; v_cycle_count bigint; v_cycle numeric;
begin
  if private.has_full_workspace_membership(p_org) is not true
    or private.crm_allowed(p_org,'dashboard','dashboard.read',false) is not true
    or private.crm_allowed(p_org,'deals','deals.read',false) is not true then perform private.forbid(); end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from>p_to or p_to-p_from>interval '366 days' then
    raise exception 'Invalid dashboard period' using errcode='22023';
  end if;
  select btrim(currency) into v_currency from public.organizations where id=p_org;
  if not exists(select 1 from unnest(array['status','won_at','value','currency']) f(name) where private.workspace_field_visible(p_org,'deal',f.name) is not true) then
    select count(d.value),avg(d.value) into v_size_count,v_size from public.deals d
      where d.organization_id=p_org and d.deleted_at is null and d.status='won' and d.won_at between p_from and p_to
        and d.currency=v_currency and private.crm_can(p_org,'deals','deals.read',d.owner_id,false);
  end if;
  if not exists(select 1 from unnest(array['status','won_at','created_at']) f(name) where private.workspace_field_visible(p_org,'deal',f.name) is not true) then
    select count(*),round(avg(extract(epoch from (d.won_at-d.created_at))/86400),1) into v_cycle_count,v_cycle from public.deals d
      where d.organization_id=p_org and d.deleted_at is null and d.status='won' and d.won_at between p_from and p_to
        and d.created_at<=d.won_at and private.crm_can(p_org,'deals','deals.read',d.owner_id,false);
  end if;
  return jsonb_build_object('average_size',case when v_size_count is null then null else jsonb_build_object('count',v_size_count,'value',v_size::text) end,
    'average_cycle',case when v_cycle_count is null then null else jsonb_build_object('count',v_cycle_count,'days',v_cycle::text) end);
end; $$;
revoke all on function public.workspace_dashboard_deal_averages(uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.workspace_dashboard_deal_averages(uuid,timestamptz,timestamptz) to authenticated;
