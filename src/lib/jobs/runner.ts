import "server-only";
import { integrations } from "@/config/server-env";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

type Job = { id: string; type: string; organization_id: string | null; payload: Record<string, unknown> };
type Admin = ReturnType<typeof createAdminClient>;

/** email.send — queued by automation "Send email from template". */
async function sendTemplateEmail(admin: Admin, job: Job) {
  const p = job.payload as { organization_id: string; template_id: string; entity_type: string; entity_id: string };
  if (!integrations.email) throw new Error("Email is not configured (RESEND_API_KEY / EMAIL_FROM)");
  const { data: tpl } = await admin
    .from("email_templates")
    .select("id, subject, body, is_active")
    .eq("id", p.template_id)
    .eq("organization_id", p.organization_id)
    .maybeSingle();
  if (!tpl?.is_active) throw new Error("Template not found or inactive");
  const { data: org } = await admin.from("organizations").select("name").eq("id", p.organization_id).single();
  let to: string | null = null;
  let name: string | null = null;
  const link: Record<string, string> = {};
  if (p.entity_type === "lead") {
    const { data } = await admin
      .from("leads")
      .select("email, full_name")
      .eq("id", p.entity_id)
      .eq("organization_id", p.organization_id)
      .maybeSingle();
    to = data?.email ?? null;
    name = data?.full_name ?? null;
    link.lead_id = p.entity_id;
  } else if (p.entity_type === "deal" || p.entity_type === "quotation") {
    const table = p.entity_type === "deal" ? "deals" : "quotations";
    const { data } = await admin
      .from(table)
      .select("contact_id")
      .eq("id", p.entity_id)
      .eq("organization_id", p.organization_id)
      .maybeSingle();
    if (data?.contact_id) {
      const { data: c } = await admin
        .from("contacts")
        .select("email, full_name")
        .eq("id", data.contact_id)
        .maybeSingle();
      to = c?.email ?? null;
      name = c?.full_name ?? null;
      link.contact_id = data.contact_id;
    }
    link[p.entity_type === "deal" ? "deal_id" : "quotation_id"] = p.entity_id;
  }
  if (!to) throw new Error("Recipient has no email address");
  const vars = { name, organization: org?.name ?? "" };
  const subject = renderTemplate(tpl.subject, vars).text;
  const body = renderTemplate(tpl.body, vars);
  const result = await sendEmail({ to, subject, text: body.text, html: body.html }, "ajix-job/" + job.id);
  await admin.from("email_logs").insert({
    organization_id: p.organization_id,
    to_email: to,
    subject,
    body_preview: body.text.slice(0, 300),
    template_id: tpl.id,
    status: result.status,
    provider_message_id: result.status === "sent" ? result.id : null,
    error: result.status === "failed" ? result.error : null,
    ...link,
  });
  if (result.status !== "sent") throw new Error(result.status === "failed" ? result.error : "Email is not configured");
}

const handlers: Record<string, (admin: Admin, job: Job) => Promise<void>> = {
  "email.send": sendTemplateEmail,
};

/** Runs maintenance, the automation queue and background jobs. Requires the service role. */
export async function runScheduledWork(worker: string) {
  const admin = createAdminClient();
  let outcome: "succeeded" | "degraded" | "failed" = "failed";
  try {
    const result = await runWorkerBatch(admin, worker);
    outcome = result.outcome;
    if (outcome !== "failed") {
      try {
        const { error } = await admin.rpc("capture_platform_usage_snapshot");
        if (error) logger.warn("usage snapshot unavailable", { code: error.code });
      } catch {
        logger.warn("usage snapshot unavailable");
      }
    }
    return result.summary;
  } finally {
    try {
      const { error } = await admin.rpc("record_platform_worker_run", { p_outcome: outcome });
      if (error) logger.warn("maintenance completion signal unavailable", { code: error.code });
    } catch {
      logger.warn("maintenance completion signal unavailable");
    }
  }
}

async function runWorkerBatch(admin: Admin, worker: string) {
  const summary: Record<string, unknown> = {};
  const maintenance = await admin.rpc("run_maintenance");
  summary.maintenance = maintenance.error ? { error: maintenance.error.message } : maintenance.data;
  const supportEscalation = await admin.rpc("mark_support_response_escalations", { p_limit: 100 });
  summary.supportEscalation = supportEscalation.error
    ? { error: "Support escalation unavailable" }
    : { marked: supportEscalation.data };
  const automation = await admin.rpc("process_automation", { p_limit: 100 });
  summary.automation = automation.error ? { error: automation.error.message } : automation.data;
  const evaluation = await admin.rpc("evaluate_platform_automation_schedule");
  summary.platformAutomation = evaluation.error ? { error: "Evaluation unavailable" } : evaluation.data;
  const reportRefresh = await admin.rpc("run_platform_analytics_refresh");
  summary.reportRefresh = reportRefresh.error
    ? { error: "Report refresh unavailable" }
    : { refreshed: reportRefresh.data };
  const { data: jobs, error } = await admin.rpc("claim_jobs", { p_worker: worker, p_limit: 25 });
  if (error) {
    summary.jobs = { error: error.message };
    return { summary, outcome: "failed" as const };
  }
  let ok = 0;
  let failed = 0;
  let unrecorded = 0;
  for (const job of (jobs ?? []) as Job[]) {
    const handler = handlers[job.type];
    try {
      if (!handler) throw new Error(`No handler for job type ${job.type}`);
      await handler(admin, job);
      const completed = await admin.rpc("complete_job", { p_job_id: job.id, p_ok: true });
      if (completed.error) unrecorded += 1;
      else ok += 1;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("job failed", { jobId: job.id, type: job.type, error: message });
      const completed = await admin.rpc("complete_job", { p_job_id: job.id, p_ok: false, p_error: message });
      if (completed.error) unrecorded += 1;
      failed += 1;
    }
  }
  summary.jobs = { claimed: (jobs ?? []).length, succeeded: ok, failed, unrecorded };
  return {
    summary,
    outcome:
      maintenance.error ||
      supportEscalation.error ||
      automation.error ||
      evaluation.error ||
      reportRefresh.error ||
      failed ||
      unrecorded
        ? ("degraded" as const)
        : ("succeeded" as const),
  };
}
