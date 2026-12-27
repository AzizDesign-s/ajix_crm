create table private.workspace_billing_contacts(
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 120), email text not null check(length(email)<=254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
 phone text check(length(phone)<=40), address text check(length(address)<=500), city text check(length(city)<=120),
 updated_at timestamptz not null default now(), updated_by uuid references auth.users(id) on delete set null
);
alter table private.workspace_billing_contacts enable row level security;
revoke all on private.workspace_billing_contacts from public,anon,authenticated,service_role;

-- Read by workspace settings managers and platform billing staff; only the workspace changes it.
create function public.workspace_billing_contact(p_org uuid,p_save boolean default false,p_contact jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); member boolean; v text[]; k text;
begin
 member:=private.has_full_workspace_membership(p_org) is true and private.crm_allowed(p_org,'settings','settings.manage',false) is true;
 if actor is null or not (member or (not p_save and private.has_platform_permission('billing.read') is true)) then perform private.forbid(); end if;
 if p_save then
  if private.crm_allowed(p_org,'settings','settings.manage',true) is not true then perform private.forbid(); end if;
  if p_contact is null then
   delete from private.workspace_billing_contacts c where c.organization_id=p_org;
  else
   if jsonb_typeof(p_contact)<>'object' or octet_length(p_contact::text)>5000 then perform private.fail('Enter valid billing details.'); end if;
   foreach k in array array['name','email','phone','address','city'] loop v:=v||nullif(btrim(p_contact->>k),''); end loop;
   if v[1] is null or length(v[1])>120 or v[2] is null or length(v[2])>254 or v[2] !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    or length(v[3])>40 or length(v[4])>500 or length(v[5])>120 then perform private.fail('Enter valid billing details.'); end if;
   insert into private.workspace_billing_contacts(organization_id,name,email,phone,address,city,updated_by) values(p_org,v[1],lower(v[2]),v[3],v[4],v[5],actor)
    on conflict(organization_id) do update set name=excluded.name,email=excluded.email,phone=excluded.phone,address=excluded.address,city=excluded.city,updated_at=now(),updated_by=actor;
  end if;
  -- Contact details stay out of the audit log.
  perform private.log_audit('organization',p_org,'workspace.billing_contact.updated','organization_settings',p_org,null,jsonb_build_object('removed',p_contact is null));
 end if;
 return (select jsonb_build_object('name',c.name,'email',c.email,'phone',c.phone,'address',c.address,'city',c.city,'updated_at',c.updated_at)
  from private.workspace_billing_contacts c where c.organization_id=p_org);
end; $$;

create function public.workspace_billing_history(p_org uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'settings','settings.manage',false) is not true then perform private.forbid(); end if;
 if p_offset is null or p_offset not between 0 and 100000 then perform private.fail('Invalid page.'); end if;
 return (with issued as (
   select i.* from public.billing_invoices i where i.organization_id=p_org and i.status<>'draft' and i.issued_at is not null
  ), events as (
   select 'issued' kind,i.id ref,i.id invoice,i.invoice_number number,i.currency,i.total amount,i.issue_date::text on_date,i.issued_at at from issued i
   union all select 'void',i.id,i.id,i.invoice_number,i.currency,i.total,(i.voided_at at time zone 'Asia/Dubai')::date::text,i.voided_at from issued i where i.voided_at is not null
   union all select 'payment',p.id,i.id,i.invoice_number,i.currency,p.amount,p.paid_on::text,p.created_at from public.billing_payments p join issued i on i.id=p.invoice_id and p.organization_id=p_org
   union all select 'credit',c.id,i.id,i.invoice_number,i.currency,c.amount,(c.created_at at time zone 'Asia/Dubai')::date::text,c.created_at from public.billing_credit_adjustments c join issued i on i.id=c.invoice_id and c.organization_id=p_org
  )
  select jsonb_build_object('total',(select count(*) from events),
   'rows',(select coalesce(jsonb_agg(to_jsonb(x) order by x.on_date desc,x.at desc,x.kind,x.ref),'[]'::jsonb) from (select * from events order by on_date desc,at desc,kind,ref limit 25 offset p_offset) x)));
end; $$;

create function public.workspace_own_job(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());
begin
 if actor is null or private.is_org_member(p_org) is not true then perform private.forbid(); end if;
 return (select jsonb_build_object('job_title',m.job_title,'role',r.name,'team',t.name,'team_leader',nullif(btrim(tl.full_name),''),
   'department',d.name,'department_head',nullif(btrim(dh.full_name),''),'branch',b.name,'branch_manager',nullif(btrim(bm.full_name),''),'joined_at',m.joined_at)
  from public.organization_memberships m join public.organization_roles r on r.id=m.role_id
   left join public.teams t on t.organization_id=p_org and t.id=m.team_id and t.archived_at is null left join public.profiles tl on tl.id=t.leader_id
   left join public.departments d on d.organization_id=p_org and d.id=m.department_id and d.archived_at is null
   left join public.organization_memberships hm on hm.organization_id=p_org and hm.id=d.head_membership_id left join public.profiles dh on dh.id=hm.user_id
   left join public.workspace_branches b on b.organization_id=p_org and b.id=m.branch_id and b.archived_at is null left join public.profiles bm on bm.id=b.manager_user_id
  where m.organization_id=p_org and m.user_id=actor and m.status='active');
end; $$;

create function public.workspace_storage_breakdown(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or private.has_full_workspace_membership(p_org) is not true
  or private.crm_allowed(p_org,'settings','settings.manage',false) is not true then perform private.forbid(); end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('kind',x.kind,'files',x.files,'bytes',x.bytes) order by x.bytes desc,x.kind),'[]'::jsonb) from (
  select case when a.activity_id is not null then 'activity' when a.quotation_id is not null then 'quotation' when a.deal_id is not null then 'deal'
    when a.lead_id is not null then 'lead' when a.contact_id is not null then 'contact' when a.company_id is not null then 'company'
    when a.product_id is not null then 'product' else 'other' end kind,count(*) files,sum(a.size_bytes) bytes
  from public.attachments a where a.organization_id=p_org and a.deleted_at is null group by 1) x);
end; $$;
revoke all on function public.workspace_billing_contact(uuid,boolean,jsonb),public.workspace_billing_history(uuid,integer),
 public.workspace_own_job(uuid),public.workspace_storage_breakdown(uuid) from public,anon,authenticated,service_role;
grant execute on function public.workspace_billing_contact(uuid,boolean,jsonb),public.workspace_billing_history(uuid,integer),
 public.workspace_own_job(uuid),public.workspace_storage_breakdown(uuid) to authenticated;
