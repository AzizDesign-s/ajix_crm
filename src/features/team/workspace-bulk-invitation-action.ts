"use server";

import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { publicEnv } from "@/config/env";
import { getAccessSummary } from "@/lib/auth/session";
import { getWorkspace } from "@/lib/auth/workspace";
import type { ActionResult } from "@/lib/errors";
import { can, canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import {
  bulkInvitePreview,
  bulkInviteRequest,
  bulkInviteMax,
  parseBulkEmails,
  type BulkInviteLink,
  type BulkInvitePreview,
} from "./workspace-bulk-invitation";

async function bulkContext(input: unknown) {
  const ctx = await getWorkspace();
  const data = bulkInviteRequest.safeParse(input);
  if (
    !data.success ||
    !can(ctx, "team.read") ||
    !canWrite(ctx, "team.manage") ||
    (await getAccessSummary())?.aal !== "aal2"
  )
    return null;
  const emails = parseBulkEmails(data.data.emails);
  return emails ? { org: ctx.organization.id, ...data.data, emails } : null;
}
export async function previewWorkspaceBulkInvitation(input: unknown): Promise<ActionResult<BulkInvitePreview>> {
  const t = await getTranslations("workspaceBulkInvitation");
  const c = await bulkContext(input);
  if (!c) return { ok: false, error: t("inputError") };
  const result = await (
    await createClient()
  ).rpc("workspace_preview_bulk_full_invitation", {
    p_org: c.org,
    p_role: c.role,
    p_team: c.team,
    p_emails: c.emails,
  });
  const parsed = bulkInvitePreview.safeParse(result.error ? null : result.data);
  return parsed.success
    ? { ok: true, data: parsed.data, message: t("previewed") }
    : { ok: false, error: t("previewError") };
}
const linkPayload = z
  .array(z.object({ email: z.email(), token: z.string().min(20).max(256) }))
  .min(1)
  .max(bulkInviteMax);
// Deliberately not runAction: that generic helper can drain queued outbound automations.
export async function issueWorkspaceBulkInvitation(input: unknown): Promise<ActionResult<BulkInviteLink[]>> {
  const t = await getTranslations("workspaceBulkInvitation");
  const c = await bulkContext(input);
  if (!c || c.confirmed !== true) return { ok: false, error: t("inputError") };
  const locale = await getLocale();
  const linkBase = new URL(`/${locale === "ar" ? "ar" : "en"}/accept-invite`, publicEnv.NEXT_PUBLIC_APP_URL);
  const result = await (
    await createClient()
  ).rpc("workspace_issue_bulk_full_invitation", {
    p_org: c.org,
    p_role: c.role,
    p_team: c.team,
    p_emails: c.emails,
    p_confirm: true,
  });
  if (result.error) return { ok: false, error: t("issueError") };
  const parsed = linkPayload.safeParse(result.data);
  if (
    !parsed.success ||
    parsed.data.length !== c.emails.length ||
    parsed.data.some((item, i) => item.email !== c.emails[i])
  )
    return { ok: false, error: t("recovery") };
  return {
    ok: true,
    message: t("created"),
    data: parsed.data.map(({ email, token }) => {
      const link = new URL(linkBase);
      link.searchParams.set("token", token);
      return { email, link: link.toString() };
    }),
  };
}
