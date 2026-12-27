-- Current record-note management. Preserve original author/parent/creation time and historical chronology.
-- Actual UI writes through one guarded RPC; no authenticated raw write or hard deletion.
revoke insert,update,delete on public.notes from authenticated;
revoke insert(organization_id,body,lead_id,contact_id,company_id,deal_id,quotation_id,owner_id) on public.notes from authenticated;
revoke update(body,is_pinned,deleted_at) on public.notes from authenticated;

-- Related quotation notes must respect the same internal-note field mask. Existing temporary support
-- historical read is preserved by the original parent policy; this does not grant support access.
create function private.workspace_related_quote_note_visible(p_org uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active')
   then private.has_full_workspace_membership(p_org) and private.workspace_quotation_note_access(p_org,false)
   else private.has_support_access(p_org,'quotations') end;
$$;
revoke all on function private.workspace_related_quote_note_visible(uuid) from public,anon,authenticated,service_role;
grant execute on function private.workspace_related_quote_note_visible(uuid) to authenticated;
create policy notes_current_visible on public.notes as restrictive for select to authenticated using (
 deleted_at is null and (quotation_id is null or private.workspace_related_quote_note_visible(organization_id)));

-- Optimistic edits use a strictly monotonic timestamp, even multiple updates in one SQL transaction.
create function private.workspace_note_revision() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at:=greatest(clock_timestamp(),old.updated_at+interval '1 microsecond'); return new; end; $$;
revoke all on function private.workspace_note_revision() from public,anon,authenticated,service_role;
create trigger zz_workspace_note_revision before update on public.notes for each row execute function private.workspace_note_revision();

create function private.workspace_record_note_scope(p_org uuid,p_entity text,p_record uuid,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 if p_entity is null or p_entity not in ('lead','contact','company','deal','quotation') or p_record is null
   or not private.has_full_workspace_membership(p_org)
   or private.workspace_field_visible(p_org,p_entity,'id') is not true
   or private.crm_parent_access(p_org,p_entity,p_record,p_write) is not true
   then return false; end if;
 if p_entity='quotation' and private.workspace_quotation_note_access(p_org,p_write) is not true then return false; end if;
 if p_write and p_entity='lead' and not exists(select 1 from public.leads l where l.organization_id=p_org and l.id=p_record
   and l.deleted_at is null and l.archived_at is null and l.converted_at is null) then return false; end if;
 return true;
end; $$;
revoke all on function private.workspace_record_note_scope(uuid,text,uuid,boolean) from public,anon,authenticated,service_role;

create function public.workspace_record_notes(
 p_org uuid,p_entity text,p_record uuid,p_operation text,p_note uuid default null,p_body text default null,
 p_expected timestamptz default null,p_pinned boolean default null
) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); n public.notes%rowtype; v_body text; v_id uuid; v_locked boolean; changed boolean:=false;
begin
 if actor is null or private.workspace_record_note_scope(p_org,p_entity,p_record,false) is not true then perform private.forbid(); end if;
 if p_operation='list' then
   return jsonb_build_object('editable',private.workspace_record_note_scope(p_org,p_entity,p_record,true),'rows',coalesce((
     select jsonb_agg(jsonb_build_object('id',x.id,'body',x.body,'pinned',x.is_pinned,
       'authorId',x.owner_id,'mine',coalesce(x.owner_id=actor,false),'createdAt',x.created_at,'updatedAt',x.updated_at)
       order by x.is_pinned desc,x.created_at desc,x.id) from (
       select * from public.notes z where z.organization_id=p_org and z.deleted_at is null
         and case p_entity when 'lead' then z.lead_id when 'contact' then z.contact_id when 'company' then z.company_id
           when 'deal' then z.deal_id when 'quotation' then z.quotation_id end=p_record
       order by z.is_pinned desc,z.created_at desc,z.id limit 50
     ) x
   ),'[]'::jsonb));
 end if;
 if p_operation not in ('add','edit','pin','remove') or p_operation is null or p_note is null
   then perform private.fail('Invalid note operation.'); end if;
 if private.workspace_record_note_scope(p_org,p_entity,p_record,true) is not true then perform private.forbid(); end if;
 -- Serialize with current record reassignment/archive/delete, then recheck the exact current scope.
 case p_entity
   when 'lead' then perform 1 from public.leads where organization_id=p_org and id=p_record for update;
   when 'contact' then perform 1 from public.contacts where organization_id=p_org and id=p_record for update;
   when 'company' then perform 1 from public.companies where organization_id=p_org and id=p_record for update;
   when 'deal' then perform 1 from public.deals where organization_id=p_org and id=p_record for update;
   when 'quotation' then perform 1 from public.quotations where organization_id=p_org and id=p_record for update;
 end case;
 v_locked:=found;
 if not v_locked or private.workspace_record_note_scope(p_org,p_entity,p_record,true) is not true then perform private.forbid(); end if;
 if p_operation in ('add','edit') then
   v_body:=nullif(btrim(p_body),'');
   if v_body is null or char_length(v_body)>20000 then perform private.fail('Invalid note.'); end if;
 end if;
 if p_operation='add' then
   if p_expected is not null or p_pinned is not null then perform private.fail('Invalid note.'); end if;
   select * into n from public.notes x where x.id=p_note and x.organization_id=p_org and x.owner_id=actor
     and case p_entity when 'lead' then x.lead_id when 'contact' then x.contact_id when 'company' then x.company_id
       when 'deal' then x.deal_id when 'quotation' then x.quotation_id end=p_record;
   if found then
     if n.deleted_at is not null or n.body is distinct from v_body then raise exception 'Note changed; refresh' using errcode='40001'; end if;
     return jsonb_build_object('id',n.id);
   end if;
   insert into public.notes(id,organization_id,body,owner_id,lead_id,contact_id,company_id,deal_id,quotation_id)
     values(p_note,p_org,v_body,actor,case when p_entity='lead' then p_record end,
       case when p_entity='contact' then p_record end,case when p_entity='company' then p_record end,
       case when p_entity='deal' then p_record end,case when p_entity='quotation' then p_record end)
     returning id into v_id;
   changed:=true;
 else
   select * into n from public.notes x where x.organization_id=p_org and x.id=p_note and x.owner_id=actor and x.deleted_at is null
     and case p_entity when 'lead' then x.lead_id when 'contact' then x.contact_id when 'company' then x.company_id
       when 'deal' then x.deal_id when 'quotation' then x.quotation_id end=p_record for update;
   if not found then perform private.forbid(); end if;
   if n.updated_at is distinct from p_expected then raise exception 'Note changed; refresh' using errcode='40001'; end if;
   v_id:=n.id;
   if p_operation='edit' then
     if p_pinned is not null then perform private.fail('Invalid note.'); end if;
     if n.body is distinct from v_body then update public.notes set body=v_body where id=v_id; changed:=true; end if;
   elsif p_operation='pin' then
     if p_pinned is null or p_body is not null then perform private.fail('Invalid note.'); end if;
     if n.is_pinned is distinct from p_pinned then update public.notes set is_pinned=p_pinned where id=v_id; changed:=true; end if;
   else
     if p_body is not null or p_pinned is not null then perform private.fail('Invalid note.'); end if;
     update public.notes set deleted_at=clock_timestamp() where id=v_id; changed:=true;
   end if;
 end if;
 if changed then
   perform private.log_audit('organization',p_org,'workspace.note.'||p_operation,'notes',v_id,
     'Record note changed',jsonb_build_object('record_entity',p_entity,'record_id',p_record,'pinned',p_pinned));
 end if;
 return jsonb_build_object('id',v_id);
end; $$;
revoke all on function public.workspace_record_notes(uuid,text,uuid,text,uuid,text,timestamptz,boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_record_notes(uuid,text,uuid,text,uuid,text,timestamptz,boolean) to authenticated;
