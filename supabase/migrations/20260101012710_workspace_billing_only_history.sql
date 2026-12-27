-- Current-subscription billing-only history. Use the existing read-only billing
-- summary boundary; never expose internal details or actor information.
create function public.workspace_billing_only_history(p_org uuid,p_subscription uuid,p_page int default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare summary jsonb; total bigint; entries jsonb;
begin
  summary:=public.workspace_billing_only_summary(p_org,p_subscription);
  if summary is null then return null; end if;
  if p_page is null or p_page<1 or p_page>10000 then raise exception 'Invalid history page' using errcode='22023'; end if;
  select count(*) into total from public.subscription_history h where h.organization_id=p_org and h.subscription_id=p_subscription;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into entries from (
    select h.id,h.event,h.to_status,h.created_at from public.subscription_history h
    where h.organization_id=p_org and h.subscription_id=p_subscription
    order by h.created_at desc,h.id desc limit 20 offset ((p_page-1)*20)
  ) x;
  return jsonb_build_object('total',total,'rows',entries);
end; $$;
revoke all on function public.workspace_billing_only_history(uuid,uuid,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_billing_only_history(uuid,uuid,int) to authenticated;
