-- The person who opened a support ticket is told when someone else replies to it or resolves it.
create function private.notify_support_reply() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype;
begin
 if new.is_internal or new.author_id is null then return null; end if;
 select * into t from public.support_tickets where id=new.ticket_id;
 if t.organization_id is null or t.created_by is null or t.created_by=new.author_id then return null; end if;
 perform private.workspace_notice(t.organization_id,t.created_by,'support.reply',
  'New reply on support ticket '||t.ticket_number,'رد جديد على تذكرة الدعم '||t.ticket_number,'/app/support?ticket='||t.id);
 return null;
end; $$;
create trigger workspace_notify_support_reply after insert on public.support_messages
 for each row execute function private.notify_support_reply();

create function private.notify_support_resolved() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or new.organization_id is null or new.created_by is null or new.created_by=(select auth.uid())
  or new.status not in ('resolved','closed') or old.status in ('resolved','closed') then return null; end if;
 perform private.workspace_notice(new.organization_id,new.created_by,'support.resolved',
  case new.status when 'resolved' then 'Support ticket '||new.ticket_number||' was resolved' else 'Support ticket '||new.ticket_number||' was closed' end,
  case new.status when 'resolved' then 'تم حل تذكرة الدعم '||new.ticket_number else 'تم إغلاق تذكرة الدعم '||new.ticket_number end,
  '/app/support?ticket='||new.id);
 return null;
end; $$;
create trigger workspace_notify_support_resolved after update of status on public.support_tickets
 for each row execute function private.notify_support_resolved();

-- Which visible messages came from AJIX support. Staff names stay private; the screen shows "AJIX support".
create function public.workspace_ticket_staff_messages(p_org uuid,p_ticket uuid) returns uuid[]
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); t public.support_tickets%rowtype;
begin
 select * into t from public.support_tickets where id=p_ticket and organization_id=p_org;
 if actor is null or t.id is null or private.is_org_member(p_org) is not true
  or (t.created_by=actor or private.has_permission(p_org,'settings.manage')) is not true then perform private.forbid(); end if;
 return coalesce((select array_agg(m.id) from public.support_messages m where m.ticket_id=p_ticket and not m.is_internal
  and exists(select 1 from public.platform_users u where u.user_id=m.author_id)
  and not exists(select 1 from public.organization_memberships o where o.organization_id=p_org and o.user_id=m.author_id)),'{}');
end; $$;

revoke all on function private.notify_support_reply(),private.notify_support_resolved(),public.workspace_ticket_staff_messages(uuid,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.workspace_ticket_staff_messages(uuid,uuid) to authenticated;
