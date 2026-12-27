-- Create one recurrence series in a single transaction; do not enqueue reminders.
create function public.create_workspace_activity_series(p_org uuid,p_activity jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := (select auth.uid());
  r public.activities%rowtype;
  zone text;
  anchor timestamp;
  local_start timestamp;
  local_due timestamp;
  local_end timestamp;
  projected timestamp;
  month_start date;
  month_end date;
  day_shift int;
  until_date date;
  original_id uuid;
  related record;
  relation_row record;
  relation_visible boolean;
  child_start timestamptz;
  child_due timestamptz;
  child_end timestamptz;
begin
  if actor is null or private.crm_allowed(p_org,'activities','activities.create',true) is not true
    or not exists(select 1 from public.organization_memberships
      where organization_id=p_org and user_id=actor and status='active' and license_key='full') then
    perform private.forbid();
  end if;
  if p_activity is null or jsonb_typeof(p_activity)<>'object' or octet_length(p_activity::text)>16384 then
    raise exception 'Invalid activity series' using errcode='22023';
  end if;
  if p_activity - array['type','subject','description','status','priority','due_at','start_at','end_at','all_day',
      'location','direction','outcome','duration_minutes','recurrence','recurrence_until','owner_id','lead_id','contact_id',
      'company_id','deal_id','quotation_id'] <> '{}'::jsonb then
    raise exception 'Invalid activity series fields' using errcode='22023';
  end if;
  select * into r from jsonb_populate_record(null::public.activities,p_activity);
  r.owner_id:=coalesce(r.owner_id,actor);
  if r.owner_id is distinct from actor and not exists(
    select 1 from public.organization_memberships
    where organization_id=p_org and user_id=r.owner_id and status='active' and license_key='full'
  ) then perform private.forbid(); end if;
  if private.crm_can(p_org,'activities','activities.create',r.owner_id,true) is not true then
    perform private.forbid();
  end if;
  if r.recurrence is null or r.recurrence not in ('daily','weekly','monthly')
    or (r.due_at is null and r.start_at is null)
    or not coalesce(isfinite(r.due_at),true) or not coalesce(isfinite(r.start_at),true) or not coalesce(isfinite(r.end_at),true)
    or not coalesce(isfinite(r.recurrence_until),true)
    or coalesce(r.status,'open') not in ('open','in_progress')
    or char_length(btrim(coalesce(r.subject,''))) not between 1 and 300
    or char_length(coalesce(r.description,''))>5000 or char_length(coalesce(r.location,''))>300
    or char_length(coalesce(r.outcome,''))>1000 or coalesce(r.duration_minutes,0) not between 0 and 1440 then
    raise exception 'Invalid activity series' using errcode='22023';
  end if;

  for related in select * from (values ('leads',r.lead_id),('contacts',r.contact_id),('companies',r.company_id),
    ('deals',r.deal_id),('quotations',r.quotation_id)) as l(module,id) where id is not null loop
    execute format('select id,owner_id from public.%I where organization_id=$1 and id=$2 and deleted_at is null for share',related.module)
      into relation_row using p_org,related.id;
    relation_visible := relation_row.id is not null and
      private.crm_can(p_org,related.module,related.module||'.read',relation_row.owner_id,false) is true;
    if not relation_visible then perform private.forbid(); end if;
  end loop;
  select timezone into zone from public.organizations where id=p_org;
  local_start := r.start_at at time zone zone;
  local_due := r.due_at at time zone zone;
  local_end := r.end_at at time zone zone;
  anchor := coalesce(local_due,local_start);
  if anchor::date not between '1900-01-01' and '2099-12-31' then
    raise exception 'Invalid activity series' using errcode='22023';
  end if;
  until_date := coalesce(r.recurrence_until,anchor::date+90);
  if until_date<anchor::date then raise exception 'Invalid recurrence end' using errcode='22023'; end if;
  insert into public.activities(organization_id,type,subject,description,status,priority,due_at,start_at,end_at,
    all_day,location,direction,outcome,duration_minutes,recurrence,recurrence_until,owner_id,created_by,
    lead_id,contact_id,company_id,deal_id,quotation_id)
    values(p_org,r.type,btrim(r.subject),r.description,coalesce(r.status,'open'),coalesce(r.priority,'medium'),
      r.due_at,r.start_at,r.end_at,coalesce(r.all_day,false),r.location,r.direction,r.outcome,r.duration_minutes,
      r.recurrence,r.recurrence_until,r.owner_id,actor,r.lead_id,r.contact_id,r.company_id,r.deal_id,r.quotation_id)
    returning id into original_id;

  for occurrence in 1..52 loop
    if r.recurrence='monthly' then
      month_start := (date_trunc('month',anchor)+make_interval(months=>occurrence))::date;
      month_end := (month_start+interval '1 month'-interval '1 day')::date;
      projected := month_start + (least(extract(day from anchor)::int,extract(day from month_end)::int)-1) + anchor::time;
    else
      projected := anchor + make_interval(days=>occurrence * case when r.recurrence='weekly' then 7 else 1 end);
    end if;
    exit when projected::date>until_date;
    day_shift := projected::date-anchor::date;
    child_due := (local_due+make_interval(days=>day_shift)) at time zone zone;
    child_start := (local_start+make_interval(days=>day_shift)) at time zone zone;
    child_end := (local_end+make_interval(days=>day_shift)) at time zone zone;
    -- A skipped DST wall time rejects the whole series; repeated times use PostgreSQL's standard-time interpretation.
    if (child_due at time zone zone) is distinct from (local_due+make_interval(days=>day_shift))
      or (child_start at time zone zone) is distinct from (local_start+make_interval(days=>day_shift))
      or (child_end at time zone zone) is distinct from (local_end+make_interval(days=>day_shift)) then
      raise exception 'A recurrence crosses a nonexistent local time' using errcode='22023';
    end if;
    insert into public.activities(organization_id,type,subject,description,status,priority,due_at,start_at,end_at,
      all_day,location,direction,outcome,duration_minutes,recurrence,recurrence_until,recurrence_parent_id,owner_id,created_by,
      lead_id,contact_id,company_id,deal_id,quotation_id)
      values(p_org,r.type,btrim(r.subject),r.description,'open',coalesce(r.priority,'medium'),
        child_due,child_start,child_end,coalesce(r.all_day,false),r.location,r.direction,r.outcome,r.duration_minutes,
        r.recurrence,r.recurrence_until,original_id,r.owner_id,actor,r.lead_id,r.contact_id,r.company_id,r.deal_id,r.quotation_id);
  end loop;
  return original_id;
end;
$$;
revoke all on function public.create_workspace_activity_series(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.create_workspace_activity_series(uuid,jsonb) to authenticated;
