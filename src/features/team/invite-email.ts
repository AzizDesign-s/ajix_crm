import "server-only";
import { getLocale } from "next-intl/server";
import { publicEnv } from "@/config/env";
import { getAccessSummary } from "@/lib/auth/session";
import { renderTemplate, sendEmail } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";

/** Emails an invitation link (when Resend is configured) and returns the link for manual sharing. Server-only. */
export async function sendInvitationEmail(
  token: string,
  email: string,
  organization: string,
  fullName?: string | null,
) {
  const locale = (await getLocale()) as "en" | "ar";
  const link = `${publicEnv.NEXT_PUBLIC_APP_URL}/${locale}/accept-invite?token=${token}`;
  const supabase = await createClient();
  const { data: tpl } = await supabase
    .from("notification_templates")
    .select("subject, body")
    .eq("key", "invitation")
    .eq("locale", locale)
    .eq("channel", "email")
    .maybeSingle();
  const summary = await getAccessSummary();
  const vars = {
    name: fullName ?? email,
    organization,
    inviter: summary?.full_name ?? summary?.email ?? "AJIX",
    link,
    expires: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  };
  const subject = renderTemplate(tpl?.subject ?? "You are invited to {{organization}} on AJIX CRM", vars).text;
  const body = renderTemplate(tpl?.body ?? "{{inviter}} invited you to {{organization}}: {{link}}", vars);
  const result = await sendEmail({ to: email, subject, text: body.text, html: body.html });
  return { link, emailed: result.status === "sent" };
}
