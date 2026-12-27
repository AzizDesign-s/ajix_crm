-- Store custom reason labels separately; keep a snapshot in the existing Lead field.
create table private.workspace_lead_reasons (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 label_en text not null check(char_length(btrim(label_en)) between 1 and 100 and label_en !~ '[[:cntrl:]]'),
 label_ar text not null check(char_length(btrim(label_ar)) between 1 and 100 and label_ar !~ '[[:cntrl:]]'),
 active boolean not null default true,
 primary key(organization_id,id)
);
alter table private.workspace_lead_reasons enable row level security;
revoke all on private.workspace_lead_reasons from public,anon,authenticated,service_role;

create function private.lead_reason_catalog(p_org uuid)
returns table(reason_key text,label_en text,label_ar text,active boolean,custom boolean)
language sql stable security definer set search_path = ''
as $$
 select v.reason_key,v.label_en,v.label_ar,true,false
 from (values
  ('not_a_fit','Not a fit','غير مناسب'),
  ('no_interest','Not interested','غير مهتم'),
  ('unreachable','Unable to reach','تعذّر التواصل'),
  ('invalid_contact','Invalid contact details','بيانات اتصال غير صحيحة')
 ) v(reason_key,label_en,label_ar)
 union all
 select r.id::text,r.label_en,r.label_ar,r.active,true from private.workspace_lead_reasons r where r.organization_id=p_org;
$$;
revoke all on function private.lead_reason_catalog(uuid) from public,anon,authenticated,service_role;

create function public.workspace_lead_reasons(p_org uuid,p_include_inactive boolean default false)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb; manage boolean;
begin
 manage:=coalesce(private.crm_allowed(p_org,'settings','settings.manage',false),false);
 if not (manage or coalesce(private.crm_allowed(p_org,'leads','leads.update',false),false) or
   coalesce(private.crm_allowed(p_org,'settings','settings.read',false),false)) then perform private.forbid(); end if;
 if p_include_inactive and not manage then perform private.forbid(); end if;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.custom,r.label_en,r.reason_key),'[]'::jsonb) into result
 from private.lead_reason_catalog(p_org) r where r.active or p_include_inactive;
 return result;
end;
$$;
revoke all on function public.workspace_lead_reasons(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_reasons(uuid,boolean) to authenticated;

create function public.workspace_manage_lead_reason(p_org uuid,p_reason uuid,p_active boolean,p_label_en text default null,p_label_ar text default null)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare changed uuid;
begin
 if not coalesce(private.crm_allowed(p_org,'settings','settings.manage',true),false) then perform private.forbid(); end if;
 if p_reason is null then
  if p_label_en is null or p_label_ar is null or p_active is distinct from true then
   raise exception 'Invalid reason' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lead-reason:'||p_org::text,0));
  if (select count(*) from private.workspace_lead_reasons r where r.organization_id=p_org)>=20 then
   perform private.fail('The workspace reason limit has been reached.'); end if;
  if exists(select 1 from private.lead_reason_catalog(p_org) r where lower(r.label_en)=lower(btrim(p_label_en)) or r.label_ar=btrim(p_label_ar))
   then perform private.fail('A reason already uses this label.'); end if;
  insert into private.workspace_lead_reasons(organization_id,label_en,label_ar)
   values(p_org,btrim(p_label_en),btrim(p_label_ar)) returning id into changed;
 else
  if p_active is null then raise exception 'Invalid reason status' using errcode='22023'; end if;
  update private.workspace_lead_reasons r set active=p_active where r.organization_id=p_org and r.id=p_reason returning r.id into changed;
 end if;
 if changed is null then return false; end if;
 perform private.log_audit('organization',p_org,case when p_reason is null then 'lead_reason.created' else 'lead_reason.updated' end,
  'lead_reasons',changed,null,jsonb_build_object('active',p_active));
 return true;
end;
$$;
revoke all on function public.workspace_manage_lead_reason(uuid,uuid,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_manage_lead_reason(uuid,uuid,boolean,text,text) to authenticated;

create function private.guard_lead_qualification_reason()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
 if ((new.status_id is distinct from old.status_id and exists(
   select 1 from public.lead_statuses s where s.organization_id=new.organization_id and s.id=new.status_id and s.category='unqualified'
 )) or new.disqualified_reason is distinct from old.disqualified_reason)
  and (current_user='authenticated' or not private.workflow_allowed('lead_qualification'))
 then perform private.fail('Open the lead to choose a disqualification reason.'); end if;
 return new;
end;
$$;
create trigger workspace_guard_lead_reason before update of status_id,disqualified_reason on public.leads
 for each row execute function private.guard_lead_qualification_reason();
revoke all on function private.guard_lead_qualification_reason() from public,anon,authenticated,service_role;

create function public.workspace_move_lead_status(p_org uuid,p_lead uuid,p_expected uuid,p_target uuid,p_reason text default null,p_locale text default 'en')
returns boolean language plpgsql security definer set search_path = ''
as $$
declare item public.leads%rowtype; target_category text; old_category text; snapshot text;
begin
 if not coalesce(private.crm_allowed(p_org,'leads','leads.update',true),false)
 or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=auth.uid()
   and m.status='active' and m.license_key='full')
 then perform private.forbid(); end if;
 if exists(select 1 from public.field_permissions f join public.organization_memberships m
  on m.organization_id=f.organization_id and m.role_id=f.role_id join public.organization_roles r on r.id=m.role_id
  where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and not r.is_superuser
   and f.entity='lead' and f.field in ('status_id','status') and f.access<>'edit')
 then perform private.forbid(); end if;
 select * into item from public.leads l where l.organization_id=p_org and l.id=p_lead and l.deleted_at is null
  and l.archived_at is null and l.converted_at is null for update;
 if not found or item.status_id is distinct from p_expected or item.status_id=p_target
  or not private.crm_can(p_org,'leads','leads.read',item.owner_id,false)
  or not private.crm_can(p_org,'leads','leads.update',item.owner_id,true)
 then return false; end if;
 select s.category into old_category from public.lead_statuses s where s.organization_id=p_org and s.id=item.status_id;
 select s.category into target_category from public.lead_statuses s where s.organization_id=p_org and s.id=p_target and s.is_active for share;
 if old_category='converted' or not found or target_category='converted' then return false; end if;
 if target_category='unqualified' then
  if exists(select 1 from public.field_permissions f join public.organization_memberships m
   on m.organization_id=f.organization_id and m.role_id=f.role_id join public.organization_roles r on r.id=m.role_id
   where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and not r.is_superuser
    and f.entity='lead' and f.field='disqualified_reason' and f.access<>'edit') then perform private.forbid(); end if;
  if p_reason is not null and length(p_reason)<=36 then
   select case when p_locale='ar' then r.label_ar else r.label_en end into snapshot
   from private.lead_reason_catalog(p_org) r where r.active and r.reason_key=p_reason;
  end if;
  if snapshot is null then raise exception 'Choose an active disqualification reason.' using errcode='22023'; end if;
 elsif p_reason is not null then raise exception 'A reason is only accepted for disqualification.' using errcode='22023';
 end if;
 perform private.allow_workflow('lead_qualification');
 update public.leads l set status_id=p_target,disqualified_reason=coalesce(snapshot,item.disqualified_reason)
 where l.organization_id=p_org and l.id=p_lead;
 perform private.end_workflow('lead_qualification');
 perform private.log_audit('organization',p_org,case when target_category='unqualified' then 'lead.disqualified' else 'lead.status_changed' end,
  'leads',p_lead,null,jsonb_strip_nulls(jsonb_build_object('previous_status',item.status_id,'status',p_target,'reason_key',p_reason)));
 return true;
end;
$$;
revoke all on function public.workspace_move_lead_status(uuid,uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_move_lead_status(uuid,uuid,uuid,uuid,text,text) to authenticated;

