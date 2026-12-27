-- Date-only organization holiday configuration. This does not reschedule existing work.
create table public.workspace_holidays (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 holiday_date date not null check(holiday_date between date '1900-01-01' and date '2199-12-31'),
 name text not null check(char_length(btrim(name)) between 1 and 100),
 updated_at timestamptz not null default clock_timestamp(),
 unique(organization_id,holiday_date)
);
alter table public.workspace_holidays enable row level security;
revoke all on public.workspace_holidays from anon,authenticated,service_role;
create function public.workspace_read_holidays(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if private.crm_allowed(p_org,'settings','settings.manage',false) is not true then perform private.forbid(); end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'holiday_date',h.holiday_date,'name',h.name,'updated_at',h.updated_at)
   order by h.holiday_date),'[]'::jsonb) into result
 from (select id,holiday_date,name,updated_at from public.workspace_holidays where organization_id=p_org order by holiday_date limit 501) h;
 return result;
end; $$;
create function public.workspace_change_holiday(p_org uuid,p_operation text,p_date date default null,p_name text default null,p_id uuid default null,p_expected timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.workspace_holidays; cleaned text; changed uuid;
begin
 if private.crm_allowed(p_org,'settings','settings.manage',true) is not true then perform private.forbid(); end if;
 if p_operation='add' then
   cleaned:=btrim(coalesce(p_name,''));
   if p_date is null or p_date not between date '1900-01-01' and date '2199-12-31' or char_length(cleaned) not between 1 and 100 or p_id is not null or p_expected is not null then return jsonb_build_object('status','invalid'); end if;
   perform 1 from public.organizations where id=p_org for update;
   if (select count(*) from public.workspace_holidays where organization_id=p_org)>=500 then return jsonb_build_object('status','limit'); end if;
   begin
     insert into public.workspace_holidays(organization_id,holiday_date,name) values(p_org,p_date,cleaned) returning id into changed;
   exception when unique_violation then return jsonb_build_object('status','duplicate'); end;
 elsif p_operation='remove' then
   if p_id is null or p_expected is null or p_date is not null or p_name is not null then return jsonb_build_object('status','invalid'); end if;
   select * into target from public.workspace_holidays where organization_id=p_org and id=p_id for update;
   if not found then return jsonb_build_object('status','stale'); end if;
   if target.updated_at is distinct from p_expected then return jsonb_build_object('status','stale'); end if;
   delete from public.workspace_holidays where organization_id=p_org and id=p_id;
   changed:=p_id;
 else return jsonb_build_object('status','invalid'); end if;
 perform private.log_audit('organization',p_org,'holiday.'||p_operation,'workspace_holidays',changed,null,jsonb_build_object('operation',p_operation));
 return jsonb_build_object('status','saved');
end; $$;
revoke all on function public.workspace_read_holidays(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_read_holidays(uuid) to authenticated;
revoke all on function public.workspace_change_holiday(uuid,text,date,text,uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.workspace_change_holiday(uuid,text,date,text,uuid,timestamptz) to authenticated;