-- AJIX CRM — 9000 Final function privilege hardening. Re-run whenever new
-- functions are added: functions are executable by PUBLIC by default.

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

grant execute on function public.get_invitation(text) to anon;

-- Service-role-only operations
revoke execute on function public.hit_rate_limit(text, int, int) from authenticated;
revoke execute on function public.enqueue_job(text, jsonb, uuid, timestamptz, text) from authenticated;
revoke execute on function public.claim_jobs(text, int) from authenticated;
revoke execute on function public.complete_job(uuid, boolean, text) from authenticated;
revoke execute on function public.run_maintenance() from authenticated;
revoke execute on function public.process_automation(int) from authenticated;
revoke execute on function public.capture_web_form_lead(text, text, jsonb) from authenticated;
revoke execute on function public.web_form_origins(text) from authenticated;
revoke execute on function public.register_meta_lead_event(text, text, text, jsonb) from authenticated;
revoke execute on function public.complete_meta_lead_event(uuid, uuid, text, jsonb, text) from authenticated;
revoke execute on function private.capture_lead_row(uuid, text, jsonb, uuid, uuid, text, text) from authenticated;
revoke execute on function private.org_accepts_writes(uuid) from authenticated;
