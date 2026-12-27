-- Batch 10: who may move deals into a stage, quotation number format, and quotation document design.

-- 1. Stage access. No row for a stage means every role that may move deals may use it.
create table private.pipeline_stage_roles(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stage_id uuid not null,
  role_id uuid not null,
  unique(organization_id,id),
  unique(organization_id,stage_id,role_id),
  foreign key(organization_id,stage_id) references public.pipeline_stages(organization_id,id) on delete cascade,
  foreign key(organization_id,role_id) references public.organization_roles(organization_id,id) on delete cascade
);
alter table private.pipeline_stage_roles enable row level security;
revoke all on private.pipeline_stage_roles from public,anon,authenticated,service_role;
-- Remembers that a stage is limited, so deleting its last role never opens it to everyone.
create table private.pipeline_stage_limits(
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stage_id uuid not null,
  unique(organization_id,id),
  unique(organization_id,stage_id),
  foreign key(organization_id,stage_id) references public.pipeline_stages(organization_id,id) on delete cascade
);
alter table private.pipeline_stage_limits enable row level security;
revoke all on private.pipeline_stage_limits from public,anon,authenticated,service_role;

create function private.stage_entry_allowed(p_org uuid,p_stage uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not exists(select 1 from private.pipeline_stage_limits l where l.organization_id=p_org and l.stage_id=p_stage)
    or exists(select 1 from public.organization_memberships m
      join public.organization_roles r on r.organization_id=m.organization_id and r.id=m.role_id
      where m.organization_id=p_org and m.user_id=p_user and m.status='active'
        and (r.is_superuser or exists(select 1 from private.pipeline_stage_roles s
          where s.organization_id=p_org and s.stage_id=p_stage and s.role_id=r.id)));
$$;
revoke all on function private.stage_entry_allowed(uuid,uuid,uuid) from public,anon,authenticated,service_role;

-- One trigger covers the board, the record page, reopening, new deals, imports and lead conversion.
create function private.guard_deal_stage_entry() returns trigger
language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
  if tg_op='UPDATE' and new.stage_id is not distinct from old.stage_id then return new; end if;
  -- Scheduled and service work has no signed-in person to check.
  if actor is null then return new; end if;
  if private.stage_entry_allowed(new.organization_id,new.stage_id,actor) is not true then
    perform private.forbid('Your role cannot move deals into this stage.');
  end if;
  return new;
end; $$;
revoke all on function private.guard_deal_stage_entry() from public,anon,authenticated,service_role;
create trigger guard_deal_stage_entry before insert or update of stage_id on public.deals
  for each row execute function private.guard_deal_stage_entry();

create function public.workspace_stage_access(p_org uuid,p_operation text,p_stage uuid default null,p_roles uuid[] default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); manager boolean; wanted uuid[]; before_roles uuid[];
begin
  manager:=private.crm_allowed(p_org,'pipelines','pipelines.manage',true) is true;
  if actor is null or (not manager and private.crm_allowed(p_org,'deals','deals.read',false) is not true) then perform private.forbid(); end if;
  if p_operation='read' then
    return jsonb_build_object(
      'closed',(select coalesce(jsonb_agg(l.stage_id order by l.stage_id),'[]'::jsonb) from private.pipeline_stage_limits l
        where l.organization_id=p_org and private.stage_entry_allowed(p_org,l.stage_id,actor) is not true),
      'limits',case when manager then (select coalesce(jsonb_object_agg(l.stage_id,(select coalesce(jsonb_agg(s.role_id order by s.role_id),'[]'::jsonb)
          from private.pipeline_stage_roles s where s.organization_id=p_org and s.stage_id=l.stage_id)),'{}'::jsonb)
        from private.pipeline_stage_limits l where l.organization_id=p_org) end,
      'roles',case when manager then (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.name,r.id),'[]'::jsonb)
        from public.organization_roles r where r.organization_id=p_org and not r.is_superuser and r.archived_at is null) end);
  end if;
  if p_operation is distinct from 'save' or not manager then perform private.forbid(); end if;
  -- Null opens the stage to everyone; an empty list keeps it for full-access roles only.
  perform 1 from public.pipeline_stages s where s.organization_id=p_org and s.id=p_stage for update;
  if not found then perform private.fail('Stage not found.'); end if;
  if p_roles is not null then
    select coalesce(array_agg(distinct x order by x),'{}'::uuid[]) into wanted from unnest(p_roles) x;
    if cardinality(wanted)>50 or array_position(wanted,null) is not null
      or (select count(*) from public.organization_roles r where r.organization_id=p_org and r.id=any(wanted) and not r.is_superuser and r.archived_at is null)<>cardinality(wanted)
      then raise exception 'Invalid stage roles.' using errcode='22023'; end if;
  end if;
  if exists(select 1 from private.pipeline_stage_limits l where l.organization_id=p_org and l.stage_id=p_stage) then
    select coalesce(array_agg(s.role_id order by s.role_id),'{}'::uuid[]) into before_roles from private.pipeline_stage_roles s where s.organization_id=p_org and s.stage_id=p_stage;
  end if;
  if before_roles is not distinct from wanted then return null; end if;
  delete from private.pipeline_stage_roles s where s.organization_id=p_org and s.stage_id=p_stage;
  if wanted is null then
    delete from private.pipeline_stage_limits l where l.organization_id=p_org and l.stage_id=p_stage;
  else
    insert into private.pipeline_stage_limits(organization_id,stage_id) values(p_org,p_stage) on conflict do nothing;
    insert into private.pipeline_stage_roles(organization_id,stage_id,role_id) select p_org,p_stage,x from unnest(wanted) x;
  end if;
  perform private.log_audit('organization',p_org,'pipeline.stage_access_changed','pipeline_stages',p_stage,null,
    jsonb_build_object('before',to_jsonb(before_roles),'after',to_jsonb(wanted)));
  return null;
end; $$;
revoke all on function public.workspace_stage_access(uuid,text,uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.workspace_stage_access(uuid,text,uuid,uuid[]) to authenticated;

-- 2. Quotation numbers. Settings live beside the prefix; missing or damaged values keep today's format.
create function private.quotation_number_format(p_settings jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object(
    'year',case when p_settings->>'number_year' in ('full','short','none') then p_settings->>'number_year' else 'full' end,
    'digits',case when p_settings->>'number_digits' ~ '^[3-8]$' then (p_settings->>'number_digits')::integer else 5 end);
$$;
create function private.format_quotation_number(p_prefix text,p_format jsonb,p_year integer,p_value integer) returns text
language sql immutable set search_path='' as $$
  -- lpad cuts longer values, so the width never drops below the number itself.
  select p_prefix||case p_format->>'year' when 'none' then '' when 'short' then '-'||lpad((p_year%100)::text,2,'0') else '-'||p_year end
    ||'-'||lpad(p_value::text,greatest((p_format->>'digits')::integer,length(p_value::text)),'0');
$$;
create function private.next_quotation_number(p_org uuid,p_prefix text) returns text
language plpgsql security definer set search_path='' as $$
declare fmt jsonb; v_year integer; value_no integer; result text;
begin
  select private.quotation_number_format(s.quotation_settings) into fmt from public.organization_settings s where s.organization_id=p_org;
  fmt:=coalesce(fmt,private.quotation_number_format('{}'::jsonb));
  select extract(year from now() at time zone o.timezone)::integer into v_year from public.organizations o where o.id=p_org;
  -- Without a year in the number, the count must never restart. Year 0 holds that running count.
  loop
    insert into public.document_sequences(scope_key,kind,year,last_value)
      values(p_org::text,'quotation',case when fmt->>'year'='none' then 0 else v_year end,1)
      on conflict(scope_key,kind,year) do update set last_value=public.document_sequences.last_value+1 returning last_value into value_no;
    result:=private.format_quotation_number(p_prefix,fmt,v_year,value_no);
    -- A changed format or prefix can meet an older number; skip it instead of failing.
    exit when not exists(select 1 from public.quotations q where q.organization_id=p_org and q.quote_number=result);
  end loop;
  return result;
end; $$;
create or replace function private.next_document_number(p_scope_key text,p_kind text,p_prefix text) returns text
language plpgsql security definer set search_path='' as $$
declare v_year int:=extract(year from now())::int; v_value int;
begin
  if p_kind='quotation' then return private.next_quotation_number(p_scope_key::uuid,p_prefix); end if;
  insert into public.document_sequences(scope_key,kind,year,last_value) values(p_scope_key,p_kind,v_year,1)
    on conflict(scope_key,kind,year) do update set last_value=public.document_sequences.last_value+1 returning last_value into v_value;
  return p_prefix||'-'||v_year||'-'||lpad(v_value::text,greatest(5,length(v_value::text)),'0');
end; $$;
revoke all on function private.quotation_number_format(jsonb),private.format_quotation_number(text,jsonb,integer,integer),private.next_quotation_number(uuid,text)
  from public,anon,authenticated,service_role;

create function public.workspace_quotation_numbering(p_org uuid,p_operation text,p_year text default null,p_digits integer default null,p_next integer default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare settings jsonb; fmt jsonb; v_year integer; used integer; prefix text; key_year integer;
begin
  if p_operation is null or p_operation not in ('read','save') or private.crm_allowed(p_org,'settings','settings.manage',p_operation='save') is not true then perform private.forbid(); end if;
  if p_operation='save' then
    perform 1 from public.organization_settings s where s.organization_id=p_org for update;
    if p_year is null or p_year not in ('full','short','none') or p_digits is null or p_digits not between 3 and 8 then
      raise exception 'Invalid quotation number format.' using errcode='22023'; end if;
  end if;
  select s.quotation_settings into settings from public.organization_settings s where s.organization_id=p_org;
  if not found then perform private.forbid(); end if;
  select extract(year from now() at time zone o.timezone)::integer into v_year from public.organizations o where o.id=p_org;
  prefix:=coalesce(nullif(settings->>'prefix',''),'QT');
  fmt:=private.quotation_number_format(settings);
  if p_operation='save' then
    fmt:=jsonb_build_object('year',p_year,'digits',p_digits);
  end if;
  key_year:=case when fmt->>'year'='none' then 0 else v_year end;
  select d.last_value into used from public.document_sequences d where d.scope_key=p_org::text and d.kind='quotation' and d.year=key_year;
  used:=coalesce(used,0);
  if p_operation='save' then
    if p_next is not null then
      if p_next<=used or p_next>9999999 then raise exception 'The next number must be higher than the last one used.' using errcode='22023'; end if;
      insert into public.document_sequences(scope_key,kind,year,last_value) values(p_org::text,'quotation',key_year,p_next-1)
        on conflict(scope_key,kind,year) do update set last_value=greatest(public.document_sequences.last_value,excluded.last_value) returning last_value into used;
    end if;
    update public.organization_settings s set quotation_settings=s.quotation_settings||jsonb_build_object('number_year',p_year,'number_digits',p_digits),
      updated_by=(select auth.uid()) where s.organization_id=p_org;
    perform private.log_audit('organization',p_org,'quotation.numbering_changed','organization_settings',p_org,null,
      jsonb_build_object('before',private.quotation_number_format(settings),'after',fmt||jsonb_build_object('next',used+1)));
  end if;
  return fmt||jsonb_build_object('next',used+1,'example',private.format_quotation_number(prefix,fmt,v_year,used+1));
end; $$;

-- 3. Quotation document design, used by the PDF. Only listed options are stored.
create function private.quotation_design_valid(p_design jsonb) returns boolean
language sql immutable set search_path='' as $$
  select coalesce(jsonb_typeof(p_design)='object'
    and p_design-array['accent','logo','tax_number','discount','signature','footer','footer_ar']='{}'::jsonb
    and p_design->>'accent' in ('navy','indigo','green','burgundy','charcoal')
    and jsonb_typeof(p_design->'logo')='boolean' and jsonb_typeof(p_design->'tax_number')='boolean'
    and jsonb_typeof(p_design->'discount')='boolean' and jsonb_typeof(p_design->'signature')='boolean'
    and jsonb_typeof(p_design->'footer')='string' and jsonb_typeof(p_design->'footer_ar')='string'
    and char_length(p_design->>'footer')<=160 and char_length(p_design->>'footer_ar')<=160
    and p_design->>'footer' !~ '[[:cntrl:]]' and p_design->>'footer_ar' !~ '[[:cntrl:]]',false);
$$;
create function public.workspace_save_quotation_design(p_org uuid,p_design jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare before_design jsonb;
begin
  if private.crm_allowed(p_org,'settings','settings.manage',true) is not true or private.crm_allowed(p_org,'quotations','quotations.manage',true) is not true
    then perform private.forbid(); end if;
  if p_design is not null and not private.quotation_design_valid(p_design) then raise exception 'Invalid quotation design.' using errcode='22023'; end if;
  select s.quotation_settings->'design' into before_design from public.organization_settings s where s.organization_id=p_org for update;
  if not found then perform private.forbid(); end if;
  if before_design is not distinct from p_design then return; end if;
  update public.organization_settings s set quotation_settings=case when p_design is null then s.quotation_settings-'design'
    else s.quotation_settings||jsonb_build_object('design',p_design) end,updated_by=(select auth.uid()) where s.organization_id=p_org;
  perform private.log_audit('organization',p_org,'quotation.design_changed','organization_settings',p_org,null,jsonb_build_object('before',before_design,'after',p_design));
end; $$;
revoke all on function private.quotation_design_valid(jsonb),public.workspace_quotation_numbering(uuid,text,text,integer,integer),public.workspace_save_quotation_design(uuid,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.workspace_quotation_numbering(uuid,text,text,integer,integer),public.workspace_save_quotation_design(uuid,jsonb) to authenticated;
