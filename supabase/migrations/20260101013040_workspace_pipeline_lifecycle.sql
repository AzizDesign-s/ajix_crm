-- Pipeline rename, archive/restore and starter templates.
-- The rules live in triggers so existing column grants cannot bypass them.
create function private.guard_pipeline_lifecycle()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.archived_at is not null and old.archived_at is null then
  if new.is_default or old.is_default then
   raise exception 'Choose another default pipeline before archiving this one.' using errcode='P0001'; end if;
  if exists(select 1 from public.deals d where d.organization_id=new.organization_id and d.pipeline_id=new.id
    and d.status='open' and d.deleted_at is null) then
   raise exception 'Move or close the open deals in this pipeline before archiving it.' using errcode='P0001'; end if;
 end if;
 if new.is_default and new.archived_at is not null then
  raise exception 'An archived pipeline cannot be the default.' using errcode='P0001'; end if;
 if new.name is distinct from old.name or (new.archived_at is null) is distinct from (old.archived_at is null) then
  perform private.log_audit('organization',new.organization_id,
   case when new.archived_at is not null and old.archived_at is null then 'pipeline.archived'
    when new.archived_at is null and old.archived_at is not null then 'pipeline.restored' else 'pipeline.renamed' end,
   'pipelines',new.id,new.name,jsonb_build_object('previous_name',old.name));
 end if;
 return new;
end; $$;
revoke all on function private.guard_pipeline_lifecycle() from public,anon,authenticated,service_role;
create trigger zz_guard_pipeline_lifecycle before update of name,archived_at,is_default on public.pipelines
 for each row execute function private.guard_pipeline_lifecycle();

-- An open deal can never enter an archived pipeline. The share lock serializes with archiving.
create function private.guard_open_deal_pipeline()
returns trigger language plpgsql security definer set search_path='' as $$
declare archived timestamptz;
begin
 if new.status<>'open' or new.deleted_at is not null then return new; end if;
 if tg_op='UPDATE' and new.pipeline_id=old.pipeline_id and old.status='open' and old.deleted_at is null then return new; end if;
 select p.archived_at into archived from public.pipelines p
  where p.organization_id=new.organization_id and p.id=new.pipeline_id for share;
 if archived is not null then raise exception 'This pipeline is archived. Restore it or choose another one.' using errcode='P0001'; end if;
 return new;
end; $$;
revoke all on function private.guard_open_deal_pipeline() from public,anon,authenticated,service_role;
create trigger zz_guard_open_deal_pipeline before insert or update of pipeline_id,status,deleted_at on public.deals
 for each row execute function private.guard_open_deal_pipeline();

create function public.workspace_rename_pipeline(p_org uuid,p_pipeline uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.crm_allowed(p_org,'pipelines','pipelines.manage',true) is not true
  then perform private.forbid(); end if;
 if (char_length(btrim(p_name)) between 1 and 80) is not true then raise exception 'Invalid pipeline name' using errcode='22023'; end if;
 update public.pipelines set name=btrim(p_name) where organization_id=p_org and id=p_pipeline;
 if not found then perform private.forbid(); end if;
end; $$;

create function public.workspace_set_pipeline_archived(p_org uuid,p_pipeline uuid,p_archived boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or p_archived is null or private.crm_allowed(p_org,'pipelines','pipelines.manage',true) is not true
  then perform private.forbid(); end if;
 perform 1 from public.organizations where id=p_org for update;
 perform 1 from public.pipelines where organization_id=p_org and id=p_pipeline for update;
 if not found then perform private.forbid(); end if;
 update public.pipelines set archived_at=case when p_archived then coalesce(archived_at,now()) end
  where organization_id=p_org and id=p_pipeline and (archived_at is null)=p_archived;
end; $$;

create function public.workspace_create_pipeline_from_template(p_org uuid,p_name text,p_template text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_stages text[][];
begin
 if (select auth.uid()) is null or private.crm_allowed(p_org,'pipelines','pipelines.manage',true) is not true
  then perform private.forbid(); end if;
 v_stages:=case p_template
  when 'general' then array[['New','جديد','10'],['Contacted','تم التواصل','25'],['Proposal','عرض السعر','50'],['Negotiation','التفاوض','75']]
  when 'real_estate' then array[['Enquiry','استفسار','10'],['Viewing booked','تم حجز المعاينة','30'],['Offer made','تم تقديم العرض','60'],['Contract','العقد','85']]
  when 'projects' then array[['Enquiry','استفسار','10'],['Site visit','زيارة الموقع','25'],['Design and scope','التصميم والنطاق','45'],['Quotation','عرض السعر','65'],['Final approval','الموافقة النهائية','85']]
  when 'services' then array[['New request','طلب جديد','10'],['Needs review','مراجعة الاحتياجات','30'],['Service proposal','عرض الخدمة','55'],['Agreement','الاتفاقية','80']]
 end;
 if v_stages is null then raise exception 'Unknown pipeline template' using errcode='22023'; end if;
 v_id:=public.workspace_create_pipeline(p_org,p_name);
 delete from public.pipeline_stages where organization_id=p_org and pipeline_id=v_id and kind='open';
 insert into public.pipeline_stages(organization_id,pipeline_id,name,name_ar,kind,probability,sort_order,color)
  select p_org,v_id,v_stages[n][1],v_stages[n][2],'open',v_stages[n][3]::integer,n,(array['blue','indigo','violet','amber','slate'])[n]
  from generate_series(1,array_length(v_stages,1)) n;
 return v_id;
end; $$;
revoke all on function public.workspace_rename_pipeline(uuid,uuid,text),public.workspace_set_pipeline_archived(uuid,uuid,boolean),
 public.workspace_create_pipeline_from_template(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_rename_pipeline(uuid,uuid,text),public.workspace_set_pipeline_archived(uuid,uuid,boolean),
 public.workspace_create_pipeline_from_template(uuid,text,text) to authenticated;
