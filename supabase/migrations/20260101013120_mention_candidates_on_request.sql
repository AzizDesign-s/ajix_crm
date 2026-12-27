-- Checking every member's access takes noticeable time in a large workspace, so names load only when asked for.
create function public.workspace_mention_candidates(p_org uuid,p_entity text,p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); people jsonb:='[]'; person record;
begin
 if actor is null or private.collaboration_access(p_org,p_entity,p_record,true) is not true then perform private.forbid(); end if;
 for person in select m.user_id,coalesce(nullif(btrim(p.full_name),''),'–') name from public.organization_memberships m
   left join public.profiles p on p.id=m.user_id where m.organization_id=p_org and m.status='active' and m.license_key='full'
    and m.user_id<>actor order by 2,1 limit 200 loop
  if private.member_can_open_record(p_org,person.user_id,p_entity,p_record) then
   people:=people||jsonb_build_object('id',person.user_id,'name',person.name); end if;
 end loop;
 return people;
end; $$;

create or replace function public.workspace_collaboration(p_org uuid,p_entity text,p_record uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.collaboration_access(p_org,p_entity,p_record,false) is not true then perform private.forbid(); end if;
 return (with items as (
   select n.id,null::uuid parent from public.notes n where p_entity<>'activity' and n.organization_id=p_org and n.deleted_at is null
    and case p_entity when 'lead' then n.lead_id when 'contact' then n.contact_id when 'company' then n.company_id
     when 'deal' then n.deal_id when 'quotation' then n.quotation_id end=p_record
   union all select c.id,c.parent_id from private.workspace_activity_comments c where p_entity='activity' and c.organization_id=p_org
    and c.activity_id=p_record and c.deleted_at is null), facts as (
   select i.id,i.parent,(select coalesce(jsonb_agg(coalesce(nullif(btrim(p.full_name),''),'–') order by x.created_at,x.id),'[]'::jsonb)
     from private.workspace_mentions x left join public.profiles p on p.id=x.user_id where i.id in (x.note_id,x.comment_id)) mentions,
    (select count(*) from private.workspace_text_versions v where i.id in (v.note_id,v.comment_id)) versions from items i)
  select coalesce(jsonb_agg(jsonb_build_object('id',f.id,'parent',f.parent,'mentions',f.mentions,'versions',f.versions)),'[]'::jsonb)
  from facts f where f.parent is not null or f.versions>0 or f.mentions<>'[]'::jsonb);
end; $$;
revoke all on function public.workspace_mention_candidates(uuid,text,uuid),public.workspace_collaboration(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_mention_candidates(uuid,text,uuid),public.workspace_collaboration(uuid,text,uuid) to authenticated;
