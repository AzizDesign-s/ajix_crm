-- Personal choice of optional in-app notices. Security, support and subscription notices always arrive.
create table private.workspace_notification_mutes(
 organization_id uuid not null references public.organizations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('quotations','tasks','leads','automation','mentions')),
 primary key(organization_id,user_id,category)
);
alter table private.workspace_notification_mutes enable row level security;
revoke all on private.workspace_notification_mutes from public,anon,authenticated,service_role;
create function private.skip_muted_notification()
returns trigger language plpgsql security definer set search_path='' as $$
declare v text:=case when new.type like 'quotation.%' then 'quotations' when new.type like 'task.%' then 'tasks' when new.type like 'lead.%' then 'leads'
 when new.type='automation' or new.type like 'automation.%' then 'automation' when new.type like 'mention.%' then 'mentions' end;
begin
 if v is not null and new.organization_id is not null and exists(select 1 from private.workspace_notification_mutes m
   where m.organization_id=new.organization_id and m.user_id=new.user_id and m.category=v) then return null; end if;
 return new;
end; $$;
create trigger aa_skip_muted_notification before insert on public.notifications for each row execute function private.skip_muted_notification();
create function public.workspace_notification_choices(p_org uuid,p_muted text[] default null)
returns text[] language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.has_full_workspace_membership(p_org) is not true or private.org_can_read(p_org) is not true then perform private.forbid(); end if;
 if p_muted is not null then
  if array_position(p_muted,null) is not null or not p_muted<@array['quotations','tasks','leads','automation','mentions'] then perform private.fail('Invalid notification choice.'); end if;
  delete from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor and not m.category=any(p_muted);
  insert into private.workspace_notification_mutes select p_org,actor,c from (select distinct unnest(p_muted) c) x on conflict do nothing;
 end if;
 return array(select m.category from private.workspace_notification_mutes m where m.organization_id=p_org and m.user_id=actor order by 1);
end; $$;

-- An administrator records when a saved Meta token stops working. The token itself is never read or returned.
alter table public.meta_page_connections add column credential_expires_on date;
create function private.can_manage_integrations(p_org uuid,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select private.has_full_workspace_membership(p_org) and (private.crm_allowed(p_org,'settings','integrations.manage',p_write)
  or private.crm_allowed(p_org,'marketing','integrations.manage',p_write))
$$;
create function public.workspace_integration_directory(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.can_manage_integrations(p_org,false) is not true then perform private.forbid(); end if;
 return jsonb_build_object(
  'forms',(select jsonb_build_object('total',count(*),'active',count(*) filter(where f.is_active),'submissions',coalesce(sum(f.submissions_count),0)) from public.web_forms f where f.organization_id=p_org),
  'meta',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.page_name,'active',c.is_active,'added_at',c.created_at,'expires_on',c.credential_expires_on) order by c.page_name,c.id),'[]'::jsonb)
    from public.meta_page_connections c where c.organization_id=p_org),
  'meta_status',(select jsonb_build_object('last_event_at',max(i.last_event_at),'has_error',coalesce(bool_or(i.last_error is not null),false)) from public.integration_configurations i where i.organization_id=p_org and i.provider like 'meta%'));
end; $$;
create function public.workspace_set_integration_expiry(p_org uuid,p_connection uuid,p_expires date)
returns date language plpgsql volatile security definer set search_path='' as $$
declare v date;
begin
 if (select auth.uid()) is null or private.can_manage_integrations(p_org,true) is not true then perform private.forbid(); end if;
 if p_expires is not null and p_expires not between current_date-3650 and current_date+3650 then perform private.fail('Choose a valid date.'); end if;
 select c.credential_expires_on into v from public.meta_page_connections c where c.organization_id=p_org and c.id=p_connection for update;
 if not found then perform private.forbid(); end if;
 if v is distinct from p_expires then
  update public.meta_page_connections set credential_expires_on=p_expires where organization_id=p_org and id=p_connection;
  perform private.log_audit('organization',p_org,'workspace.integration_expiry.updated','meta_page_connections',p_connection,null,
   jsonb_build_object('credential_expires_on',jsonb_build_object('from',v,'to',p_expires)));
 end if;
 return p_expires;
end; $$;
revoke all on function private.skip_muted_notification(),public.workspace_notification_choices(uuid,text[]),private.can_manage_integrations(uuid,boolean),
 public.workspace_integration_directory(uuid),public.workspace_set_integration_expiry(uuid,uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.workspace_notification_choices(uuid,text[]),public.workspace_integration_directory(uuid),
 public.workspace_set_integration_expiry(uuid,uuid,date) to authenticated;
