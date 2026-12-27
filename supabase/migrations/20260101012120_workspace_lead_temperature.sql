-- Manual temperature is intentionally absent from raw lead columns and export projections.
create table private.workspace_lead_temperatures(
 organization_id uuid not null, lead_id uuid not null,
 temperature text check(temperature in ('cold','warm','hot')),
 revision bigint not null check(revision>0),
 primary key(organization_id,lead_id),
 foreign key(organization_id,lead_id) references public.leads(organization_id,id) on delete cascade
);
alter table private.workspace_lead_temperatures enable row level security;
revoke all on private.workspace_lead_temperatures from public,anon,authenticated,service_role;
create function private.can_edit_lead_temperature(p_org uuid,p_owner uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(private.crm_can(p_org,'leads','leads.update',p_owner,true),false)
  and exists(select 1 from public.organization_memberships m join public.organization_roles r
    on r.organization_id=m.organization_id and r.id=m.role_id
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full'
      and (r.is_superuser or not exists(select 1 from public.field_permissions f
        where f.organization_id=p_org and f.role_id=r.id and f.entity='lead' and f.field='temperature' and f.access<>'edit')))
$$;
revoke all on function private.can_edit_lead_temperature(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_lead_temperature(p_org uuid,p_lead uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not coalesce(private.workspace_field_visible(p_org,'lead','temperature'),false) then perform private.forbid(); end if;
 select jsonb_build_object('temperature',t.temperature,'revision',coalesce(t.revision,0)::text,
    'can_edit',l.archived_at is null and l.converted_at is null and private.can_edit_lead_temperature(p_org,l.owner_id))
 into result from public.leads l left join private.workspace_lead_temperatures t on t.organization_id=l.organization_id and t.lead_id=l.id
 where l.organization_id=p_org and l.id=p_lead and l.deleted_at is null
   and private.crm_can(p_org,'leads','leads.read',l.owner_id,false);
 if not found then perform private.forbid(); end if;
 return result;
end; $$;

create function public.workspace_set_lead_temperature(p_org uuid,p_lead uuid,p_expected bigint,p_temperature text)
returns text language plpgsql security definer set search_path='' as $$
declare owner uuid; current_row private.workspace_lead_temperatures%rowtype;
begin
 if p_expected is null or p_expected<0 or (p_temperature is not null and p_temperature not in ('cold','warm','hot'))
  then perform private.fail('Invalid lead temperature.'); end if;
 select owner_id into owner from public.leads where organization_id=p_org and id=p_lead and deleted_at is null
    and archived_at is null and converted_at is null for update;
 if not found or not coalesce(private.crm_can(p_org,'leads','leads.read',owner,false),false)
   or not coalesce(private.workspace_field_visible(p_org,'lead','temperature'),false)
   or not private.can_edit_lead_temperature(p_org,owner) then perform private.forbid(); end if;
 select * into current_row from private.workspace_lead_temperatures where organization_id=p_org and lead_id=p_lead;
 if coalesce(current_row.revision,0)<>p_expected then return 'stale'; end if;
 if current_row.temperature is not distinct from p_temperature then return 'unchanged'; end if;
 insert into private.workspace_lead_temperatures as previous(organization_id,lead_id,temperature,revision)
   values(p_org,p_lead,p_temperature,1)
   on conflict(organization_id,lead_id) do update set temperature=excluded.temperature,revision=previous.revision+1;
 perform private.log_audit('organization',p_org,'lead.temperature_changed','leads',p_lead,null,null);
 return 'saved';
end; $$;
revoke all on function public.workspace_lead_temperature(uuid,uuid),public.workspace_set_lead_temperature(uuid,uuid,bigint,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_temperature(uuid,uuid),public.workspace_set_lead_temperature(uuid,uuid,bigint,text) to authenticated;
