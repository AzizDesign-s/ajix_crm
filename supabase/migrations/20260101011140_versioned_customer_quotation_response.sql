-- Pin manual replies to the approved version already sent to the customer.
create function private.record_versioned_quotation_response(
  p_org uuid,p_quotation_id uuid,p_version uuid,p_event text,p_notes text
) returns void
language plpgsql security definer set search_path='' as $$
declare q public.quotations%rowtype;
begin
  if p_event is null or p_event not in ('accepted','declined','revision_requested')
      or char_length(coalesce(p_notes,''))>2000 then
    perform private.fail('Invalid customer response.');
  end if;
  select * into q from public.quotations where id=p_quotation_id and organization_id=p_org and deleted_at is null for update;
  if not found or not private.quotation_pricing_allowed(p_org,false)
      or not private.crm_can(p_org,'quotations','quotations.update',q.owner_id,true) then perform private.forbid(); end if;
  if p_version is distinct from q.current_version_id or q.current_version_id is null
      or q.customer_status is distinct from 'sent' or q.internal_status is distinct from 'approved'
      or not exists (select 1 from public.quotation_versions v
        where v.id=p_version and v.quotation_id=q.id and v.organization_id=p_org and v.status='approved' and v.is_locked)
      or not exists (select 1 from public.quotation_responses r where r.organization_id=p_org
        and r.quotation_id=q.id and r.version_id=p_version and r.event='sent') then
    perform private.fail('Choose the current approved and sent quotation version.');
  end if;
  if p_event='revision_requested' and exists (select 1 from public.quotation_responses r
    where r.organization_id=p_org and r.quotation_id=q.id and r.version_id=p_version and r.event='revision_requested')
    then return; end if;
  perform private.allow_workflow('quotation');
  if p_event in ('accepted','declined') then
    update public.quotations set customer_status=p_event,responded_at=now() where id=q.id and organization_id=p_org;
  end if;
  insert into public.quotation_responses(organization_id,quotation_id,version_id,event,channel,notes,recorded_by)
    values(p_org,q.id,p_version,p_event,'manual',nullif(btrim(p_notes),''),(select auth.uid()));
  perform private.log_audit('organization',p_org,'quotation.customer_'||p_event,'quotations',q.id,null,
    jsonb_build_object('version_id',p_version,'channel','manual'));
  perform private.end_workflow('quotation');
end;
$$;
revoke all on function private.record_versioned_quotation_response(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;

create function public.workspace_record_quotation_response(p_org uuid,p_quotation_id uuid,p_version uuid,p_event text,p_notes text default null)
returns void language sql security definer set search_path='' as $$
  select private.record_versioned_quotation_response(p_org,p_quotation_id,p_version,p_event,p_notes);
$$;
revoke all on function public.workspace_record_quotation_response(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_record_quotation_response(uuid,uuid,uuid,text,text) to authenticated;

-- Keep the old action signature, and apply the same version/approval rules.
create or replace function public.record_quotation_response(p_quotation_id uuid,p_event text,p_notes text default null)
returns void language plpgsql security definer set search_path='' as $$
declare scope_org uuid; version_id uuid;
begin
  select q.organization_id,q.current_version_id into scope_org,version_id
    from public.quotations q where q.id=p_quotation_id and q.deleted_at is null;
  if not found then perform private.forbid(); end if;
  perform private.record_versioned_quotation_response(scope_org,p_quotation_id,version_id,p_event,p_notes);
end;
$$;
