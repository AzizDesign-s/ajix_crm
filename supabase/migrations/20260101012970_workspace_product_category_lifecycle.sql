-- Reversible category lifecycle without deleting or reclassifying linked catalog records.
alter table public.product_categories add column archived_at timestamptz;
alter table public.product_categories add column updated_at timestamptz not null default now();

grant select (archived_at,updated_at) on public.product_categories to authenticated;

create function private.guard_archived_product_category() returns trigger
language plpgsql security definer set search_path='' as $$
declare inactive boolean;
begin
  if new.category_id is null or new.deleted_at is not null then return new; end if;
  select c.archived_at is not null into inactive from public.product_categories c
    where c.organization_id=new.organization_id and c.id=new.category_id for key share;
  if not found or inactive then perform private.forbid('Archived or unavailable product category.'); end if;
  return new;
end; $$;
revoke all on function private.guard_archived_product_category() from public,anon,authenticated,service_role;
create trigger guard_archived_product_category before insert or update of organization_id,category_id,deleted_at on public.products
for each row execute function private.guard_archived_product_category();

create function public.workspace_product_category_lifecycle(p_org uuid,p_id uuid,p_operation text,p_expected timestamptz,p_name text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.product_categories; cleaned text;
begin
  if private.crm_allowed(p_org,'products','products.read',false) is not true
    or private.crm_allowed(p_org,'products','products.update',true) is not true
    or private.permission_scope(p_org,'products.read') is distinct from 'all'::public.record_scope
    or private.permission_scope(p_org,'products.update') is distinct from 'all'::public.record_scope
    or exists(select 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
        join public.field_permissions f on f.organization_id=m.organization_id and f.role_id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and not r.is_superuser
        and f.entity='product' and f.field='category_id' and f.access in ('read','hidden'))
  then perform private.forbid(); end if;
  if p_operation is null or p_operation not in ('rename','archive','restore') or p_expected is null then return jsonb_build_object('status','invalid'); end if;
  select * into target from public.product_categories where organization_id=p_org and id=p_id for update;
  if not found then perform private.forbid(); end if;
  if target.updated_at is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
  if p_operation='rename' then
    cleaned:=btrim(coalesce(p_name,''));
    if target.archived_at is not null or char_length(cleaned) not between 1 and 100 then return jsonb_build_object('status','invalid'); end if;
    if target.name=cleaned then return jsonb_build_object('status','saved'); end if;
    begin
      update public.product_categories set name=cleaned, updated_at=clock_timestamp() where organization_id=p_org and id=p_id;
    exception when unique_violation then return jsonb_build_object('status','duplicate'); end;
  elsif p_operation='archive' then
    if p_name is not null or target.archived_at is not null then return jsonb_build_object('status','invalid'); end if;
    if exists(select 1 from public.products p where p.organization_id=p_org and p.category_id=p_id and p.deleted_at is null)
      then return jsonb_build_object('status','in_use'); end if;
    update public.product_categories set archived_at=clock_timestamp(), updated_at=clock_timestamp() where organization_id=p_org and id=p_id;
  else
    if p_name is not null or target.archived_at is null then return jsonb_build_object('status','invalid'); end if;
    update public.product_categories set archived_at=null, updated_at=clock_timestamp() where organization_id=p_org and id=p_id;
  end if;
  perform private.log_audit('organization',p_org,'product_category.'||p_operation,'product_categories',p_id,null,jsonb_build_object('operation',p_operation));
  return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_product_category_lifecycle(uuid,uuid,text,timestamptz,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_product_category_lifecycle(uuid,uuid,text,timestamptz,text) to authenticated;
