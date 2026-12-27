-- Customer reopening is explicit and does not create a message or restart the first-response clock.
create function private.require_customer_ticket_write(p_org uuid,p_creator uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (select auth.uid()) is null or p_org is null or private.org_access_level(p_org) is distinct from 'write'
    or not (p_creator is not distinct from (select auth.uid()) or private.has_permission(p_org,'settings.manage'))
    then perform private.forbid(); end if;
end;
$$;

create function public.reopen_workspace_support_ticket(p_org uuid,p_ticket uuid,p_expected timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype;
begin
  select * into t from public.support_tickets where id=p_ticket and organization_id=p_org for update;
  if not found then perform private.forbid(); end if;
  perform private.require_customer_ticket_write(t.organization_id,t.created_by);
  if t.status not in ('closed','resolved') or p_expected is null or t.updated_at is distinct from p_expected
    then return 'conflict'; end if;
  update public.support_tickets set status='open',resolved_at=null where id=t.id;
  perform private.log_audit('organization',p_org,'support_ticket.reopened','support_tickets',t.id,null,
    jsonb_build_object('previous_status',t.status));
  return 'reopened';
end;
$$;

create function public.reply_workspace_support_ticket(p_org uuid,p_ticket uuid,p_body text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype;
begin
  select * into t from public.support_tickets where id=p_ticket and organization_id=p_org for update;
  if not found then perform private.forbid(); end if;
  perform private.require_customer_ticket_write(t.organization_id,t.created_by);
  if t.status in ('closed','resolved') then perform private.fail('Reopen the ticket before replying.'); end if;
  if char_length(coalesce(btrim(p_body),'')) not between 1 and 10000 then
    perform private.fail('Enter a message between 1 and 10000 characters.');
  end if;
  insert into public.support_messages(ticket_id,author_id,body,is_internal)
    values(t.id,(select auth.uid()),btrim(p_body),false);
  update public.support_tickets set status=case when status='waiting_on_customer' then 'open' else status end
    where id=t.id;
end;
$$;

-- Keep the legacy function usable for authorized ordinary replies, but stop its
-- implicit resolved-ticket reopening and apply the same customer boundary.
create or replace function public.reply_support_ticket(p_ticket uuid,p_body text,p_internal boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_is_support boolean := private.has_platform_permission('support.read') and private.has_platform_permission('support.manage');
  v_ticket public.support_tickets%rowtype;
  v_message_at timestamptz;
begin
  if v_user is null then perform private.forbid(); end if;
  select * into v_ticket from public.support_tickets where id=p_ticket for update;
  if not found then perform private.forbid(); end if;
  if not v_is_support then
    if coalesce(p_internal,true) then perform private.forbid(); end if;
    perform public.reply_workspace_support_ticket(v_ticket.organization_id,p_ticket,p_body);
    return;
  end if;
  if v_ticket.status='closed' then perform private.fail('Reopen the ticket before replying.'); end if;
  if char_length(coalesce(btrim(p_body),'')) not between 1 and 10000 then
    perform private.fail('Enter a message between 1 and 10000 characters.');
  end if;
  insert into public.support_messages(ticket_id,author_id,body,is_internal)
    values(p_ticket,v_user,btrim(p_body),coalesce(p_internal,false)) returning created_at into v_message_at;
  update public.support_tickets set
    first_staff_public_reply_at=case when v_ticket.response_tracking_started_at is not null and not coalesce(p_internal,false)
      then coalesce(first_staff_public_reply_at,v_message_at) else first_staff_public_reply_at end,
    status=case when not coalesce(p_internal,false) and status in ('open','in_progress') then 'waiting_on_customer' else status end
    where id=p_ticket;
end;
$$;

revoke all on function private.require_customer_ticket_write(uuid,uuid),
  public.reopen_workspace_support_ticket(uuid,uuid,timestamptz), public.reply_workspace_support_ticket(uuid,uuid,text)
  from public,anon,authenticated,service_role;
grant execute on function public.reopen_workspace_support_ticket(uuid,uuid,timestamptz), public.reply_workspace_support_ticket(uuid,uuid,text) to authenticated;
