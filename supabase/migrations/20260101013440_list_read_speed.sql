-- Reading a CRM list checked access again for every row: about 1.5 ms each on a small server, so a list with a
-- total stopped loading at a few thousand records. Who may read what is unchanged. Two things are different:
-- 1. The shared checks are written in plpgsql, which keeps its plan, instead of being planned again on every call.
-- 2. The list policies work out what a person may read once per query instead of once per row.

create or replace function private.has_platform_permission(p_permission text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select exists (
      select 1
      from public.platform_users pu
      join public.platform_role_permissions rp on rp.role_id = pu.role_id
      where pu.user_id = (select auth.uid())
        and pu.status = 'active'
        and (not pu.mfa_required or coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2')
        and (rp.permission_key = p_permission or rp.permission_key = 'platform.all')
    ));
end; $$;

create or replace function private.org_can_read(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.org_access_level(p_org) in ('write', 'read'));
end; $$;

create or replace function private.org_can_write(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.org_access_level(p_org) = 'write');
end; $$;

create or replace function private.is_org_member(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.org_access_level(p_org) <> 'none');
end; $$;

create or replace function private.module_entitled(p_org uuid, p_module text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select
      exists (select 1 from public.modules m where m.key = p_module and m.category = 'system')
      or (
        exists (select 1 from public.modules m where m.key = p_module and m.is_available)
        and not exists (
          select 1 from public.organization_module_entitlements e
          where e.organization_id = p_org and e.module_key = p_module and e.grant_type = 'revoke'
            and (e.expires_at is null or e.expires_at > now())
        )
        and (
          exists (
            select 1 from public.organization_module_entitlements e
            where e.organization_id = p_org and e.module_key = p_module and e.grant_type = 'grant'
              and (e.expires_at is null or e.expires_at > now())
          )
          or exists (
            select 1
            from public.subscriptions s
            join public.package_version_modules pvm on pvm.package_version_id = s.package_version_id
            where s.organization_id = p_org
              and s.status in ('trialing', 'active', 'grace', 'expired')
              and pvm.module_key = p_module
              and pvm.inclusion = 'included'
          )
        )
      ));
end; $$;

create or replace function private.module_enabled(p_org uuid, p_module text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (with recursive required(key,path,cycle) as (
      select p_module,array[p_module]::text[],false
      union all
      select d.depends_on,r.path || d.depends_on,d.depends_on=any(r.path)
      from required r
      join public.modules m on m.key=r.key and m.category<>'system'
      join public.module_dependencies d on d.module_key=r.key
      where not r.cycle and cardinality(r.path)<24
    )
    select p_module is not null and not exists(
      select 1 from required r
      where r.cycle
         or not private.module_entitled(p_org,r.key)
         or not (
           exists(select 1 from public.modules m where m.key=r.key and m.category='system')
           or exists(select 1 from public.organization_module_activations a
             where a.organization_id=p_org and a.module_key=r.key and a.is_active)
         )
         or (cardinality(r.path)>=24 and exists(
           select 1 from public.module_dependencies d where d.module_key=r.key
         ))
    ));
end; $$;

create or replace function private.two_factor_blocked(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select (select auth.uid()) is not null and coalesce((select auth.jwt())->>'aal','aal1')<>'aal2'
      and exists(select 1 from private.workspace_security_policies p
        join public.organization_memberships m on m.organization_id=p.organization_id and m.user_id=(select auth.uid())
          and m.status='active' and m.license_key='full'
        join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
        where p.organization_id=p_org and p.enforced_from<=now()
          and (p.two_factor='everyone' or (p.two_factor='administrators' and r.is_superuser))));
end; $$;

create or replace function private.permission_scope(p_org uuid, p_permission text) returns public.record_scope
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.workspace_license_scope_ceiling(
      m.license_key,
      p_permission,
      case when m.license_key = 'full' and r.is_superuser then 'all'::public.record_scope else (
        select rp.scope from public.role_permissions rp
        where rp.role_id = m.role_id and rp.permission_key = p_permission
      ) end
    )
    from public.organization_memberships m
    join public.organization_roles r on r.id = m.role_id and r.organization_id = m.organization_id
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active'
      and not private.two_factor_blocked(p_org));
end; $$;

create or replace function private.has_permission(p_org uuid, p_permission text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.permission_scope(p_org, p_permission) is not null);
end; $$;

create or replace function private.same_team(p_org uuid, p_owner uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select exists (
      select 1
      from public.organization_memberships me
      join public.organization_memberships mo
        on mo.organization_id = me.organization_id and mo.team_id = me.team_id
      where me.organization_id = p_org
        and me.user_id = (select auth.uid())
        and me.team_id is not null
        and mo.user_id = p_owner
    ));
end; $$;

create or replace function private.has_support_access(p_org uuid, p_module text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select private.has_platform_permission('support.access_customer_data')
      and exists (
        select 1 from public.support_access_grants g
        where g.organization_id = p_org
          and g.requested_by = (select auth.uid())
          and g.status = 'approved'
          and now() between g.starts_at and g.expires_at
          and (p_module = any (g.module_scope) or '*' = any (g.module_scope))
      ));
end; $$;

create or replace function private.crm_allowed(p_org uuid, p_module text, p_permission text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select (case when p_write then private.org_can_write(p_org) else private.org_can_read(p_org) end)
      and private.module_enabled(p_org, p_module)
      and private.has_permission(p_org, p_permission));
end; $$;

create or replace function private.crm_can(p_org uuid, p_module text, p_permission text, p_owner uuid, p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select (case when p_write then private.org_can_write(p_org) else private.org_can_read(p_org) end)
      and private.module_enabled(p_org, p_module)
      and private.can_scope(p_org, p_permission, p_owner));
end; $$;

create or replace function private.workspace_raw_crm_allowed(p_org uuid, p_entity text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select case when p_entity not in ('lead','contact','company','deal','product') then false else
     coalesce((select (r.is_superuser or not exists(
       select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id
         and f.entity=p_entity and f.access='hidden'))
       from public.organization_memberships m join public.organization_roles r on r.id=m.role_id and r.organization_id=m.organization_id
       where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
         and private.org_access_level(p_org) in ('read','write')),false)
     or (not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active') and private.has_support_access(p_org,case p_entity when 'company' then 'companies' else p_entity||'s' end))
    end);
end; $$;

create or replace function private.quotation_pricing_allowed(p_org uuid, p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select coalesce((
      select r.is_superuser or not exists (
        select 1 from public.field_permissions f
        where f.organization_id=m.organization_id and f.role_id=m.role_id
          and (f.access='hidden' or (p_write and f.entity='quotation' and f.access='read'))
          and ((f.entity='deal' and f.field='value')
            or (f.entity='product' and f.field in ('unit_price','max_discount_percent'))
            or (f.entity='quotation' and f.field in ('pricing','total','subtotal','discount_total','tax_total','grand_total','unit_price','discount_percent','max_discount_percent','quantity','currency','line_total','tax_rate','line_subtotal','line_discount','line_tax')))
      )
      from public.organization_memberships m
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
    ), false));
end; $$;

create or replace function private.workspace_quotation_title_allowed(p_org uuid, p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select coalesce((
      select r.is_superuser or not exists (
        select 1 from public.field_permissions f where f.organization_id=m.organization_id
          and f.role_id=m.role_id and f.entity='quotation' and f.field='title'
          and (f.access='hidden' or (p_write and f.access='read'))
      )
      from public.organization_memberships m join public.organization_roles r
        on r.organization_id=m.organization_id and r.id=m.role_id
      where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
    ),false));
end; $$;

create or replace function private.quotation_raw_visible(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select (private.quotation_pricing_allowed(p_org,false) and private.workspace_quotation_title_allowed(p_org,false))
      or (not exists (
        select 1 from public.organization_memberships m
        where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active'
      ) and private.has_support_access(p_org,'quotations')));
end; $$;

create or replace function private.has_full_workspace_membership(p_org uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
  return (select exists (
      select 1 from public.organization_memberships m
      where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.license_key = 'full'
    ) and not private.two_factor_blocked(p_org));
end; $$;

-- Organizations whose records this person may all read: their own workspaces with the "all" scope, and
-- workspaces with an approved, current support access grant.
create function private.readable_orgs(p_module text,p_permission text) returns setof uuid
language sql stable security definer set search_path='' as $$
 select m.organization_id from public.organization_memberships m
 where m.user_id=(select auth.uid()) and m.status='active' and private.org_can_read(m.organization_id)
  and private.module_enabled(m.organization_id,p_module) and private.permission_scope(m.organization_id,p_permission)='all'
 union
 select g.organization_id from public.support_access_grants g
 where g.requested_by=(select auth.uid()) and g.status='approved' and private.has_support_access(g.organization_id,p_module)
$$;

-- With the "own" or "team" scope: the owners whose records this person may read, in each organization.
create function private.readable_owners(p_module text,p_permission text) returns table(organization_id uuid,owner_id uuid)
language sql stable security definer set search_path='' as $$
 with mine as materialized (
  select m.organization_id,m.team_id,private.permission_scope(m.organization_id,p_permission) scope
  from public.organization_memberships m
  where m.user_id=(select auth.uid()) and m.status='active' and private.org_can_read(m.organization_id)
   and private.module_enabled(m.organization_id,p_module)
 )
 select mine.organization_id,(select auth.uid()) from mine where mine.scope in ('own','team')
 union
 select o.organization_id,o.user_id from mine
 join public.organization_memberships o on o.organization_id=mine.organization_id and o.team_id=mine.team_id
 where mine.scope='team'
$$;

-- Organizations where no field of this record type is hidden from this person.
create function private.raw_record_orgs(p_entity text) returns setof uuid
language sql stable security definer set search_path='' as $$
 select c.id from (
  select m.organization_id id from public.organization_memberships m where m.user_id=(select auth.uid()) and m.status='active'
  union select g.organization_id from public.support_access_grants g where g.requested_by=(select auth.uid()) and g.status='approved'
 ) c where case when p_entity='quotation' then private.quotation_raw_visible(c.id) else private.workspace_raw_crm_allowed(c.id,p_entity) end
$$;

revoke all on function private.readable_orgs(text,text),private.readable_owners(text,text),private.raw_record_orgs(text) from public,anon,authenticated,service_role;
grant execute on function private.readable_orgs(text,text),private.readable_owners(text,text),private.raw_record_orgs(text) to authenticated;

alter policy leads_select on public.leads using (
 organization_id in (select private.readable_orgs('leads','leads.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('leads','leads.read') r)
);
alter policy contacts_select on public.contacts using (
 organization_id in (select private.readable_orgs('contacts','contacts.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('contacts','contacts.read') r)
);
alter policy companies_select on public.companies using (
 organization_id in (select private.readable_orgs('companies','companies.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('companies','companies.read') r)
);
alter policy deals_select on public.deals using (
 organization_id in (select private.readable_orgs('deals','deals.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('deals','deals.read') r)
);
alter policy products_select on public.products using (
 organization_id in (select private.readable_orgs('products','products.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('products','products.read') r)
);
alter policy activities_select on public.activities using (
 organization_id in (select private.readable_orgs('activities','activities.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('activities','activities.read') r)
);
alter policy quotations_select on public.quotations using (
 organization_id in (select private.readable_orgs('quotations','quotations.read'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('quotations','quotations.read') r)
 or organization_id in (select private.readable_orgs('quotations','quotations.approve'))
 or (organization_id,owner_id) in (select r.organization_id,r.owner_id from private.readable_owners('quotations','quotations.approve') r)
);

alter policy leads_raw_field_read_gate on public.leads using (organization_id in (select private.raw_record_orgs('lead')));
alter policy contacts_raw_field_read_gate on public.contacts using (organization_id in (select private.raw_record_orgs('contact')));
alter policy companies_raw_field_read_gate on public.companies using (organization_id in (select private.raw_record_orgs('company')));
alter policy deals_raw_field_read_gate on public.deals using (organization_id in (select private.raw_record_orgs('deal')));
alter policy products_raw_field_read_gate on public.products using (organization_id in (select private.raw_record_orgs('product')));
alter policy quotation_financial_scope on public.quotations using (organization_id in (select private.raw_record_orgs('quotation')));
alter policy quotation_financial_scope on public.quotation_items using (organization_id in (select private.raw_record_orgs('quotation')));
alter policy quotation_financial_scope on public.quotation_versions using (organization_id in (select private.raw_record_orgs('quotation')));
alter policy quotation_financial_scope on public.quotation_approvals using (organization_id in (select private.raw_record_orgs('quotation')));
alter policy quotation_financial_scope on public.quotation_responses using (organization_id in (select private.raw_record_orgs('quotation')));
