-- A seat-change impact preview, not proration. subscriptions.price is scalar
-- and published license term snapshots are reference-only. Never infer a seat rate.
create function public.preview_full_seat_request_impact(
  p_scope text,p_target uuid,p_kind text,p_quantity integer
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.subscriptions%rowtype; counts jsonb; v_limit bigint; v_projected bigint; v_shortfall bigint; v_use bigint; v_renewal timestamptz;
begin
  if p_kind is null or p_kind not in ('increase','reduce_at_renewal')
    or p_quantity is null or p_quantity not between 1 and 100000
    then raise exception 'Invalid Full seat preview' using errcode='22023'; end if;
  if p_scope='workspace' then
    if not private.crm_allowed(p_target,'settings','settings.manage',false) then perform private.forbid(); end if;
    select * into s from public.subscriptions where organization_id=p_target and status in ('active','trialing','grace','suspended');
  elsif p_scope='platform' then
    if not (private.has_platform_permission('organizations.read') and private.has_platform_permission('subscriptions.read'))
      then perform private.forbid(); end if;
    select * into s from public.subscriptions where id=p_target and status in ('active','trialing','grace','suspended');
  else perform private.forbid();
  end if;
  if s.id is null then return null; end if;
  counts:=private.workspace_seat_summary(s.organization_id);
  if counts is null then return null; end if;
  v_limit:=(counts->>'limit')::bigint;
  v_use:=(counts->>'active')::bigint+(counts->>'reserved')::bigint;
  v_renewal:=case when s.current_period_end>statement_timestamp() then s.current_period_end end;
  if v_limit is not null and (p_kind='increase' or (v_renewal is not null and p_quantity<=v_limit)) then
    v_projected:=v_limit+case when p_kind='increase' then p_quantity else -p_quantity end;
    v_shortfall:=greatest(0,v_use-v_projected);
  end if;
  return jsonb_build_object(
    'kind',p_kind,'quantity',p_quantity,'current_active',(counts->>'active')::bigint,
    'current_reserved',(counts->>'reserved')::bigint,'effective_limit',v_limit,
    'projected_limit',v_projected,'projected_shortfall',v_shortfall,'renewal_at',v_renewal,
    'currency',s.currency,'pricing','quote_required',
    'projection_state',case when p_kind='reduce_at_renewal' and v_renewal is null then 'renewal_unavailable'
      when v_limit is null then 'no_numeric_limit'
      when p_kind='reduce_at_renewal' and p_quantity>v_limit then 'exceeds_limit'
      else 'illustrative' end
  );
end;
$$;
revoke all on function public.preview_full_seat_request_impact(text,uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.preview_full_seat_request_impact(text,uuid,text,integer) to authenticated;
