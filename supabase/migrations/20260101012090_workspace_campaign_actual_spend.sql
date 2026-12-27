-- Manually reported lifetime spend is separate from the planned budget and provider telemetry.
create table private.workspace_campaign_spend(
 organization_id uuid not null,
 campaign_id uuid not null,
 amount numeric(15,3),
 currency text,
 revision integer not null check(revision>0),
 primary key(organization_id,campaign_id),
 foreign key(organization_id,campaign_id) references public.campaigns(organization_id,id) on delete cascade,
 check((amount is null and currency is null) or (amount is not null and currency is not null and amount>=0 and currency in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')))
);
alter table private.workspace_campaign_spend enable row level security;
revoke all on private.workspace_campaign_spend from public,anon,authenticated,service_role;

create function public.workspace_campaign_spend_summary(p_org uuid,p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $spend$
declare v_cpl boolean;
begin
 if not coalesce(private.crm_allowed(p_org,'marketing','marketing.read',false)
   and private.crm_allowed(p_org,'marketing','marketing.manage',false),false)
   or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full') then perform private.forbid(); end if;
 if p_ids is null or cardinality(p_ids)>100 then raise exception 'Invalid campaign spend page' using errcode='22023'; end if;
 v_cpl:=coalesce(private.crm_allowed(p_org,'leads','leads.read',false)
   and private.permission_scope(p_org,'leads.read')='all'
   and private.workspace_field_visible(p_org,'lead','campaign_id'),false);
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'amount',s.amount::text,'currency',s.currency,'revision',coalesce(s.revision,0),
   'cost_per_lead',case when v_cpl and s.amount is not null and leads.total>0
      then round(s.amount/leads.total,case when s.currency in ('OMR','BHD','KWD') then 3 else 2 end)::text end,
   'cost_count',case when v_cpl and s.amount is not null then leads.total end))
   from public.campaigns c
   left join private.workspace_campaign_spend s on s.organization_id=c.organization_id and s.campaign_id=c.id
   cross join lateral (select count(*) as total from public.leads l where v_cpl and s.amount is not null
     and l.organization_id=c.organization_id and l.campaign_id=c.id and l.deleted_at is null
     and private.crm_can(p_org,'leads','leads.read',l.owner_id,false)) leads
   where c.organization_id=p_org and c.id=any(p_ids)),'[]'::jsonb);
end;
$spend$;

create function public.change_workspace_campaign_spend(p_org uuid,p_campaign uuid,p_expected integer,p_amount text,p_currency text)
returns text language plpgsql security definer set search_path='' as $spend$
declare v_revision integer; v_amount numeric(15,3);
begin
 if not coalesce(private.crm_allowed(p_org,'marketing','marketing.read',false)
   and private.crm_allowed(p_org,'marketing','marketing.manage',true),false)
   or not exists(select 1 from public.organization_memberships m where m.organization_id=p_org
      and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full') then perform private.forbid(); end if;
 if p_expected is null or p_expected<0 or (p_amount is null)<>(p_currency is null) then
   raise exception 'Invalid campaign spend' using errcode='22023'; end if;
 if p_amount is not null then
   if p_currency not in ('AED','SAR','USD','EUR','GBP','INR','QAR','KWD','BHD','OMR')
     or length(p_amount)>16
     or p_amount !~ '^[0-9]{1,12}([.][0-9]{1,3})?$'
     or (p_currency not in ('OMR','BHD','KWD') and length(split_part(p_amount,'.',2))>2)
     then raise exception 'Invalid campaign amount or currency' using errcode='22023'; end if;
   v_amount:=p_amount::numeric(15,3);
 end if;
 perform 1 from public.campaigns where organization_id=p_org and id=p_campaign for update;
 if not found then return 'unavailable'; end if;
 if not coalesce(private.crm_allowed(p_org,'marketing','marketing.manage',true),false) then perform private.forbid(); end if;
 select revision into v_revision from private.workspace_campaign_spend where organization_id=p_org and campaign_id=p_campaign;
 if coalesce(v_revision,0)<>p_expected then return 'conflict'; end if;
 if v_revision is null and v_amount is null then return 'unchanged'; end if;
 insert into private.workspace_campaign_spend(organization_id,campaign_id,amount,currency,revision)
 values(p_org,p_campaign,v_amount,p_currency,coalesce(v_revision,0)+1)
 on conflict(organization_id,campaign_id) do update set amount=excluded.amount,currency=excluded.currency,revision=excluded.revision;
 -- Audit that the value changed, without exposing the financial value to audit-only roles.
 perform private.log_audit('organization',p_org,case when v_amount is null then 'campaign.spend_cleared' else 'campaign.spend_recorded' end,
   'campaign',p_campaign,null,jsonb_build_object('revision',coalesce(v_revision,0)+1));
 return case when v_amount is null then 'cleared' else 'saved' end;
end;
$spend$;
revoke all on function public.workspace_campaign_spend_summary(uuid,uuid[]),
  public.change_workspace_campaign_spend(uuid,uuid,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.workspace_campaign_spend_summary(uuid,uuid[]),
  public.change_workspace_campaign_spend(uuid,uuid,integer,text,text) to authenticated;
