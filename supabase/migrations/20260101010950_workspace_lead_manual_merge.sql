-- Manual, non-destructive duplicate consolidation. Only a recorded, current
-- match can merge and no related row or tag is moved to another record.
create function private.lead_duplicate_visible(p_org uuid,p_source uuid,p_match uuid,p_kind text)
returns boolean language sql stable security definer set search_path = ''
as $$
 select auth.uid() is not null
 and exists(select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=auth.uid()
   and m.status='active' and m.license_key='full')
 and exists(select 1 from public.leads l where l.organization_id=p_org and l.id=p_source and l.deleted_at is null
   and l.archived_at is null and private.crm_can(p_org,'leads','leads.read',l.owner_id,false))
 and case p_kind when 'lead' then exists(select 1 from public.leads l where l.organization_id=p_org and l.id=p_match
   and l.deleted_at is null and l.archived_at is null and private.crm_can(p_org,'leads','leads.read',l.owner_id,false))
 when 'contact' then exists (select 1 from public.contacts c where c.organization_id=p_org and c.id=p_match
   and c.deleted_at is null and private.crm_can(p_org,'contacts','contacts.read',c.owner_id,false))
 else false end;
$$;
revoke all on function private.lead_duplicate_visible(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function private.lead_duplicate_visible(uuid,uuid,uuid,text) to authenticated;

alter policy duplicate_candidates_select on public.duplicate_candidates using (
   record_type='lead' and private.lead_duplicate_visible(organization_id,record_id,match_id,match_type)
   and private.workspace_raw_crm_allowed(organization_id,'lead')
   and private.workspace_raw_crm_allowed(organization_id,match_type)
);

create function private.plan_lead_merge(p_org uuid,p_candidate uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare c public.duplicate_candidates%rowtype; src public.leads%rowtype; dest public.leads%rowtype;
  eligible text[]; blocked text;
begin
 select * into c from public.duplicate_candidates x where x.id=p_candidate and x.organization_id=p_org and x.record_type='lead'
  and x.status='pending' and private.lead_duplicate_visible(p_org,x.record_id,x.match_id,x.match_type);
 if not found then perform private.forbid(); end if;
 select * into src from public.leads l where l.organization_id=p_org and l.id=c.record_id;
 if c.match_type<>'lead' then return jsonb_build_object('blocked','contact'); end if;
 select * into dest from public.leads l where l.organization_id=p_org and l.id=c.match_id;
 if not private.crm_can(p_org,'leads','leads.update',src.owner_id,true) or not private.crm_can(p_org,'leads','leads.update',dest.owner_id,true)
   then blocked:='access';
 elsif exists(select 1 from public.field_permissions f join public.organization_memberships m
   on m.organization_id=f.organization_id and m.role_id=f.role_id join public.organization_roles r on r.id=m.role_id
   where m.organization_id=p_org and m.user_id=auth.uid() and m.status='active' and not r.is_superuser and f.entity='lead'
      and f.access in ('hidden','read') and f.field in ('email','phone','whatsapp','company_name','job_title','website','estimated_value'))
   then blocked:='fields';
 elsif src.converted_at is not null or dest.converted_at is not null or
   exists(select 1 from public.lead_conversions x where x.organization_id=p_org and x.lead_id in (src.id,dest.id))
   then blocked:='converted';
 elsif not coalesce(coalesce(src.email_normalized=dest.email_normalized,false) or
   (length(src.phone_normalized)>=7 and length(dest.phone_normalized)>=7 and right(src.phone_normalized,9)=right(dest.phone_normalized,9)),false)
   then blocked:='not_current';
 elsif src.external_ref is not null or src.external_source is not null
   or exists(select 1 from public.contacts x where x.organization_id=p_org and x.source_lead_id=src.id)
   or exists(select 1 from public.deals x where x.organization_id=p_org and x.lead_id=src.id)
   or exists(select 1 from public.activities x where x.organization_id=p_org and x.lead_id=src.id)
   or exists(select 1 from public.notes x where x.organization_id=p_org and x.lead_id=src.id)
   or exists(select 1 from public.attachments x where x.organization_id=p_org and x.lead_id=src.id)
   or exists(select 1 from public.email_logs x where x.organization_id=p_org and x.lead_id=src.id)
   or exists(select 1 from public.record_tags x where x.organization_id=p_org and x.entity_type='lead' and x.entity_id=src.id)
   then blocked:='linked';
 end if;
 if blocked is not null then return jsonb_build_object('blocked',blocked); end if;
 select coalesce(array_agg(k order by ordinal),'{}') into eligible from unnest(array['email','phone','whatsapp','company_name','job_title','website','estimated_value']) with ordinality as keys(k,ordinal)
  where (to_jsonb(dest)->k)='null'::jsonb and (to_jsonb(src)->k)<>'null'::jsonb;
 return jsonb_build_object('blocked',null,'fields',eligible,
   'revision',jsonb_build_array(src.updated_at,dest.updated_at,eligible));
end;
$$;
revoke all on function private.plan_lead_merge(uuid,uuid) from public,anon,authenticated,service_role;

create function public.workspace_lead_merge_preview(p_org uuid,p_candidate uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$ select private.plan_lead_merge(p_org,p_candidate); $$;
revoke all on function public.workspace_lead_merge_preview(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_merge_preview(uuid,uuid) to authenticated;

create function public.workspace_merge_duplicate_lead(p_org uuid,p_candidate uuid,p_revision jsonb)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare c public.duplicate_candidates%rowtype; src public.leads%rowtype; plan jsonb;
begin
 select * into c from public.duplicate_candidates x where x.id=p_candidate and x.organization_id=p_org
   and x.record_type='lead' and x.match_type='lead' and x.status='pending'
   and private.lead_duplicate_visible(p_org,x.record_id,x.match_id,x.match_type) for update;
 if not found then return false; end if;
 -- Lock both rows in ID order, including the outgoing record before checking linked business data.
 perform 1 from public.leads l where l.organization_id=p_org and l.id in (c.record_id,c.match_id) order by l.id for update;
 plan:=private.plan_lead_merge(p_org,p_candidate);
 if plan->>'blocked' is not null or p_revision is null or p_revision is distinct from plan->'revision' then return false; end if;
 select * into src from public.leads l where l.organization_id=p_org and l.id=c.record_id;
 -- Keep the complete original and all audit history. No physical delete or reassignment.
 update public.leads set deleted_at=statement_timestamp(),archived_at=statement_timestamp()
  where organization_id=p_org and id=c.record_id;
 update public.leads l set
    email=coalesce(l.email, src.email),
    phone=coalesce(l.phone, src.phone),
    whatsapp=coalesce(l.whatsapp, src.whatsapp),
    company_name=coalesce(l.company_name, src.company_name),
    job_title=coalesce(l.job_title, src.job_title),
    website=coalesce(l.website, src.website),
    estimated_value=coalesce(l.estimated_value, src.estimated_value)
 where l.organization_id=p_org and l.id=c.match_id and jsonb_array_length(plan->'fields')>0;
 update public.duplicate_candidates x set status='merged',reviewed_at=statement_timestamp(),reviewed_by=auth.uid()
  where x.organization_id=p_org and x.id=p_candidate;
 perform private.log_audit('organization',p_org,'duplicate.merge_into_match','leads',c.record_id,null,
   jsonb_build_object('match_id',c.match_id,'candidate_id',c.id,'fields',plan->'fields'));
 return true;
end;
$$;
revoke all on function public.workspace_merge_duplicate_lead(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.workspace_merge_duplicate_lead(uuid,uuid,jsonb) to authenticated;

alter function public.resolve_duplicate(uuid,text) set schema private;
revoke all on function private.resolve_duplicate(uuid,text) from public,anon,authenticated,service_role;
create function public.resolve_duplicate(p_candidate_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
 if p_action is null or p_action not in ('not_duplicate','archive_record') then perform private.forbid(); end if;
 if not exists(select 1 from public.duplicate_candidates c where c.id=p_candidate_id and c.record_type='lead' and c.status='pending'
   and private.lead_duplicate_visible(c.organization_id,c.record_id,c.match_id,c.match_type))
 then perform private.forbid(); end if;
 return private.resolve_duplicate(p_candidate_id,p_action);
end;
$$;
revoke all on function public.resolve_duplicate(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.resolve_duplicate(uuid,text) to authenticated;


create function public.workspace_lead_duplicate_candidates(p_org uuid)
returns table(id uuid,record_id uuid,match_type text,match_id uuid,reasons text[],score int,created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(private.crm_allowed(p_org,'leads','leads.read',false),false) then perform private.forbid(); end if;
  return query
  select c.id,c.record_id,c.match_type,c.match_id,
    case when private.workspace_raw_crm_allowed(p_org,'lead') and private.workspace_raw_crm_allowed(p_org,c.match_type)
      then c.reasons else '{}'::text[] end,
    case when private.workspace_raw_crm_allowed(p_org,'lead') and private.workspace_raw_crm_allowed(p_org,c.match_type)
      then c.score end,c.created_at
  from public.duplicate_candidates c
  where c.organization_id=p_org and c.record_type='lead' and c.status='pending'
    and private.lead_duplicate_visible(p_org,c.record_id,c.match_id,c.match_type)
  order by c.created_at desc,c.id desc limit 100;
end;
$$;
revoke all on function public.workspace_lead_duplicate_candidates(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_lead_duplicate_candidates(uuid) to authenticated;

create function public.workspace_resolve_lead_duplicate(p_org uuid,p_candidate_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
 if not exists(select 1 from public.duplicate_candidates c where c.organization_id=p_org and c.id=p_candidate_id)
  then perform private.forbid(); end if;
 return public.resolve_duplicate(p_candidate_id,p_action);
end;
$$;
revoke all on function public.workspace_resolve_lead_duplicate(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_resolve_lead_duplicate(uuid,uuid,text) to authenticated;
