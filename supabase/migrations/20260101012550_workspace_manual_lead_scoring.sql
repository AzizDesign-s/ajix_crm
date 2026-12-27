-- Explicit scoring recommendation; existing manual score remains authoritative until confirmed.
create table private.workspace_lead_score_rules(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 qualified int not null check(qualified between 0 and 100),
 priority int not null check(priority between 0 and 100),
 follow_up int not null check(follow_up between 0 and 100),
 revision bigint not null check(revision>0),
 check(qualified+priority+follow_up<=100)
);
alter table private.workspace_lead_score_rules enable row level security;
revoke all on private.workspace_lead_score_rules from public,anon,authenticated,service_role;

create function public.workspace_lead_score_rules(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r private.workspace_lead_score_rules%rowtype;
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',false) then perform private.forbid(); end if;
 select * into r from private.workspace_lead_score_rules where organization_id=p_org;
 return jsonb_build_object('qualified',coalesce(r.qualified,0),'priority',coalesce(r.priority,0),'follow_up',coalesce(r.follow_up,0),'revision',coalesce(r.revision,0)::text);
end; $$;
revoke all on function public.workspace_lead_score_rules(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_score_rules(uuid) to authenticated;

create function public.workspace_set_lead_score_rules(p_org uuid,p_expected bigint,p_qualified int,p_priority int,p_follow_up int) returns text
language plpgsql security definer set search_path='' as $$
declare r private.workspace_lead_score_rules%rowtype;
begin
 if not private.crm_allowed(p_org,'settings','settings.manage',true) then perform private.forbid(); end if;
 if p_expected is null or p_expected<0 or p_qualified is null or p_priority is null or p_follow_up is null
 or p_qualified not between 0 and 100 or p_priority not between 0 and 100 or p_follow_up not between 0 and 100
 or p_qualified+p_priority+p_follow_up>100 then perform private.fail('Invalid score weights.'); end if;
 perform pg_advisory_xact_lock(hashtextextended('lead-score-rules:'||p_org::text,0));
 select * into r from private.workspace_lead_score_rules where organization_id=p_org for update;
 if coalesce(r.revision,0)<>p_expected then return 'conflict'; end if;
 if coalesce(r.qualified,0)=p_qualified and coalesce(r.priority,0)=p_priority and coalesce(r.follow_up,0)=p_follow_up then return 'unchanged'; end if;
 insert into private.workspace_lead_score_rules as previous(organization_id,qualified,priority,follow_up,revision)
 values(p_org,p_qualified,p_priority,p_follow_up,1)
 on conflict(organization_id) do update set qualified=excluded.qualified,priority=excluded.priority,follow_up=excluded.follow_up,revision=previous.revision+1;
 perform private.log_audit('organization',p_org,'lead_score.rules_changed','lead_score_rules',p_org,null,null);
 return 'saved';
end; $$;
revoke all on function public.workspace_set_lead_score_rules(uuid,bigint,int,int,int) from public,anon,authenticated,service_role;
grant execute on function public.workspace_set_lead_score_rules(uuid,bigint,int,int,int) to authenticated;

create function private.lead_score_can_edit(p_org uuid,p_owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce(private.crm_can(p_org,'leads','leads.update',p_owner,true),false)
 and exists(select 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full'
 and (r.is_superuser or not exists(select 1 from public.field_permissions f where f.organization_id=p_org and f.role_id=r.id
 and f.entity='lead' and f.field='score' and f.access<>'edit')));
$$;
revoke all on function private.lead_score_can_edit(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_lead_score_preview(p_org uuid,p_lead uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare l public.leads%rowtype; r private.workspace_lead_score_rules%rowtype; category text; criteria jsonb:='[]'; points int:=0; earned int;
begin
 if not private.workspace_field_visible(p_org,'lead','score') or not private.workspace_field_visible(p_org,'lead','updated_at')
 or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full') then return null; end if;
 select * into l from public.leads where organization_id=p_org and id=p_lead and archived_at is null and deleted_at is null and converted_at is null
 and private.crm_can(p_org,'leads','leads.read',owner_id,false);
 if not found then return null; end if;
 select * into r from private.workspace_lead_score_rules where organization_id=p_org;
 if not found or r.qualified+r.priority+r.follow_up=0 then return jsonb_build_object('configured',false); end if;
 if (r.qualified>0 and (not private.workspace_field_visible(p_org,'lead','status_id') or not private.workspace_field_visible(p_org,'lead','status')))
 or (r.priority>0 and not private.workspace_field_visible(p_org,'lead','priority'))
 or (r.follow_up>0 and not private.workspace_field_visible(p_org,'lead','next_follow_up_at')) then return null; end if;
 if r.qualified>0 then
   select s.category into category from public.lead_statuses s where s.organization_id=p_org and s.id=l.status_id;
   earned:=case when category='qualified' then r.qualified else 0 end;
   criteria:=criteria||jsonb_build_array(jsonb_build_object('key','qualified','weight',r.qualified,'earned',earned)); points:=points+earned;
 end if;
 if r.priority>0 then
   earned:=case when l.priority in ('high','urgent') then r.priority else 0 end;
   criteria:=criteria||jsonb_build_array(jsonb_build_object('key','priority','weight',r.priority,'earned',earned)); points:=points+earned;
 end if;
 if r.follow_up>0 then
   earned:=case when l.next_follow_up_at is not null then r.follow_up else 0 end;
   criteria:=criteria||jsonb_build_array(jsonb_build_object('key','follow_up','weight',r.follow_up,'earned',earned)); points:=points+earned;
 end if;
 return jsonb_build_object('configured',true,'can_edit',private.lead_score_can_edit(p_org,l.owner_id),'snapshot',jsonb_build_object(
 'revision',r.revision::text,'record_revision',l.updated_at,'current',l.score,'suggested',points,'criteria',criteria));
end; $$;
revoke all on function public.workspace_lead_score_preview(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_score_preview(uuid,uuid) to authenticated;

create function public.workspace_apply_lead_score(p_org uuid,p_lead uuid,p_expected jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare l public.leads%rowtype; preview jsonb;
begin
 if p_expected is null or jsonb_typeof(p_expected)<>'object' or octet_length(p_expected::text)>2000 then perform private.fail('Invalid score preview.'); end if;
 perform 1 from public.organization_memberships m join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
 where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and m.license_key='full' for share of m,r;
 if not found then perform private.forbid(); end if;
 perform pg_advisory_xact_lock(hashtextextended('lead-score-rules:'||p_org::text,0));
 select * into l from public.leads where organization_id=p_org and id=p_lead and deleted_at is null and archived_at is null and converted_at is null
 and private.crm_can(p_org,'leads','leads.read',owner_id,false) and private.crm_can(p_org,'leads','leads.update',owner_id,true) for update;
 if not found or not private.lead_score_can_edit(p_org,l.owner_id) then perform private.forbid(); end if;
 perform 1 from public.lead_statuses where organization_id=p_org and id=l.status_id for share;
 preview:=public.workspace_lead_score_preview(p_org,p_lead);
 if preview is null or preview->>'configured'<>'true' or preview->>'can_edit'<>'true' then perform private.forbid(); end if;
 if preview->'snapshot' is distinct from p_expected then return 'conflict'; end if;
 if l.score=(preview->'snapshot'->>'suggested')::int then return 'unchanged'; end if;
 update public.leads set score=(preview->'snapshot'->>'suggested')::int where organization_id=p_org and id=p_lead;
 perform private.log_audit('organization',p_org,'lead.score_applied','leads',p_lead,null,null);
 return 'saved';
end; $$;
revoke all on function public.workspace_apply_lead_score(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_apply_lead_score(uuid,uuid,jsonb) to authenticated;
