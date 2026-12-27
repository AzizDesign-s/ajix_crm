-- Bulk Full invitations are manual links only. Preview neither reserves seats
-- nor returns anyone outside the submitted list and current workspace.
create function private.guard_bulk_full_invitation(p_org uuid,p_role uuid,p_team uuid)
returns void language plpgsql stable security definer set search_path='' as $$
declare v_rank int; v_super boolean; v_team uuid;
begin
 if coalesce((select auth.jwt())->>'aal','')<>'aal2'
   or not private.crm_allowed(p_org,'team','team.read',false)
   or not private.crm_allowed(p_org,'team','team.manage',true)
   or not exists(select 1 from public.organizations where id=p_org and status='active')
 then perform private.forbid(); end if;
 select r.rank,r.is_superuser,m.team_id into v_rank,v_super,v_team
   from public.organization_memberships m join public.organization_roles r on r.organization_id=p_org and r.id=m.role_id
   where m.organization_id=p_org and m.user_id=(select auth.uid()) and m.status='active' and m.license_key='full';
 if not found or (
   private.permission_scope(p_org,'team.manage')='all'
   or (private.permission_scope(p_org,'team.manage')='team' and p_team is not null and p_team=v_team)
 ) is not true then perform private.forbid(); end if;
 if not exists(select 1 from public.organization_roles r where r.organization_id=p_org and r.id=p_role
   and not r.is_superuser and (v_super or r.rank<v_rank)) then perform private.forbid(); end if;
 if p_team is not null and not exists(select 1 from public.teams t where t.organization_id=p_org and t.id=p_team)
 then perform private.forbid(); end if;
end;
$$;

create function public.workspace_preview_bulk_full_invitation(p_org uuid,p_role uuid,p_team uuid,p_emails text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_summary jsonb; v_rows jsonb; v_ready boolean;
begin
 perform private.guard_bulk_full_invitation(p_org,p_role,p_team);
 if p_emails is null or array_ndims(p_emails)<>1 or cardinality(p_emails) not between 1 and 20
   or exists(select 1 from unnest(p_emails) e where e is null or char_length(btrim(e))>254
     or btrim(e) !~ '^[A-Za-z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$')
   or (select count(distinct lower(btrim(e))) from unnest(p_emails) e)<>cardinality(p_emails)
 then raise exception 'Enter 1 to 20 distinct valid emails' using errcode='22023'; end if;

 v_summary := private.workspace_seat_summary(p_org);
 select jsonb_agg(jsonb_build_object('email',e.email,'status',e.status) order by e.ordinality),
   bool_and(e.status='ready') into v_rows,v_ready
 from (
   select lower(btrim(raw.value)) email,raw.ordinality,
     case when exists(select 1 from public.organization_memberships m join auth.users u on u.id=m.user_id
         where m.organization_id=p_org and lower(u.email)=lower(btrim(raw.value))) then 'member'
       when exists(select 1 from public.invitations i where i.organization_id=p_org and i.kind='organization'
         and i.status='pending' and i.expires_at>statement_timestamp() and lower(i.email::text)=lower(btrim(raw.value)))
       then 'pending'
       else 'ready' end status
   from unnest(p_emails) with ordinality raw(value,ordinality)
 ) e;
 return jsonb_build_object(
   'rows',v_rows,'available',v_summary->'available','limit',v_summary->'limit',
   'has_subscription',coalesce((v_summary->>'has_subscription')::boolean,false),
   'can_issue',coalesce((v_summary->>'has_subscription')::boolean,false) and v_ready
     and ((v_summary->>'limit') is null or (v_summary->>'available')::int>=cardinality(p_emails))
 );
end;
$$;

create function public.workspace_issue_bulk_full_invitation(p_org uuid,p_role uuid,p_team uuid,p_emails text[],p_confirm boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_status jsonb; v_email text; v_token text; v_result jsonb:='[]'; v_hour_count bigint;
begin
 perform private.guard_bulk_full_invitation(p_org,p_role,p_team);
 if p_confirm is distinct from true then raise exception 'Confirm reservation before creating links' using errcode='22023'; end if;
 -- Joins the same durable serialization boundary as single seat reservations.
 perform private.advance_organization_seat_generation(p_org);
 perform 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid()) for share;
 if not found then perform private.forbid(); end if;
 perform 1 from public.organization_roles r where r.organization_id=p_org and (r.id=p_role or r.id=(
   select m.role_id from public.organization_memberships m where m.organization_id=p_org and m.user_id=(select auth.uid())
 )) order by r.id for share;
 if not exists(select 1 from public.organization_roles r where r.organization_id=p_org and r.id=p_role)
 then perform private.forbid(); end if;
 if p_team is not null then
   perform 1 from public.teams t where t.organization_id=p_org and t.id=p_team for share;
   if not found then perform private.forbid(); end if;
 end if;
 v_status:=public.workspace_preview_bulk_full_invitation(p_org,p_role,p_team,p_emails);
 if not coalesce((v_status->>'can_issue')::boolean,false)
 then raise exception 'Bulk invitation needs a fresh eligible preview and enough Full seats' using errcode='22023'; end if;
 select coalesce(sum((l.changes->>'count')::int),0) into v_hour_count from public.audit_logs l
   where l.organization_id=p_org and l.scope='organization' and l.action='workspace.invitation.bulk_links_created'
     and l.created_at > statement_timestamp()-interval '1 hour';
 if v_hour_count+cardinality(p_emails)>60 then raise exception 'Bulk invitation hourly limit reached' using errcode='22023'; end if;
 foreach v_email in array p_emails loop
   v_email:=lower(btrim(v_email));
   v_token:=public.create_org_invitation(p_org,v_email,p_role,p_team,null);
   v_result:=v_result||jsonb_build_array(jsonb_build_object('email',v_email,'token',v_token));
 end loop;
 perform private.log_audit('organization',p_org,'workspace.invitation.bulk_links_created','invitations',null,
   'Manual Full invitation links created',jsonb_build_object('count',cardinality(p_emails),'role_id',p_role,'team_id',p_team));
 return v_result;
end;
$$;
revoke all on function private.guard_bulk_full_invitation(uuid,uuid,uuid),
 public.workspace_preview_bulk_full_invitation(uuid,uuid,uuid,text[]),
 public.workspace_issue_bulk_full_invitation(uuid,uuid,uuid,text[],boolean) from public,anon,authenticated,service_role;
grant execute on function public.workspace_preview_bulk_full_invitation(uuid,uuid,uuid,text[]),
 public.workspace_issue_bulk_full_invitation(uuid,uuid,uuid,text[],boolean) to authenticated;
