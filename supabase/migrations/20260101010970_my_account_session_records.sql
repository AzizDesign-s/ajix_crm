-- Metadata-only provider records; never expose Auth credentials or identifiers.
create function public.read_my_account_session_records()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_uid uuid := (select auth.uid());
  v_claim text := (select auth.jwt())->>'session_id';
  v_relation regclass;
  v_result jsonb;
begin
  if v_uid is null then perform private.forbid(); end if;
  if v_claim is null or v_claim !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then return null; end if;
  v_relation:=pg_catalog.to_regclass('auth.sessions');
  if v_relation is null or not exists(select 1 from pg_catalog.pg_class where oid=v_relation and relkind in ('r','p'))
    then return null; end if;
  if (select count(*) from pg_catalog.pg_attribute a where a.attrelid=v_relation and a.attnum>0 and not a.attisdropped
    and ((a.attname in ('id','user_id') and a.atttypid='pg_catalog.uuid'::regtype)
      or (a.attname='created_at' and a.atttypid='pg_catalog.timestamptz'::regtype)))<>3 then return null; end if;
  -- Constant SQL and bound UUIDs; no hard provider schema dependency at migration time.
  execute $data$
    select case when exists(select 1 from auth.sessions where id=$2 and user_id=$1) then (
      select jsonb_build_object('records',coalesce(jsonb_agg(
        jsonb_build_object('created_at',s.created_at,'current',s.id=$2)
        order by (s.id=$2) desc,s.created_at desc nulls last,s.id
      ),'[]'::jsonb))
      from (select id,created_at from auth.sessions where user_id=$1
        order by (id=$2) desc,created_at desc nulls last,id limit 10) s
    ) end
  $data$ into v_result using v_uid,v_claim::uuid;
  return v_result;
exception when undefined_table or undefined_column or insufficient_privilege or datatype_mismatch then
  return null;
end;
$$;
revoke all on function public.read_my_account_session_records() from public,anon,authenticated,service_role;
grant execute on function public.read_my_account_session_records() to authenticated;
