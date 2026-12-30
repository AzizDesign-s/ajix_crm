import "server-only";

import { publicEnv } from "@/config/env";
import { renderTemplate, sendEmail } from "@/lib/email/resend";

export function invitationLink(token: string, locale: "en" | "ar") {
  return publicEnv.NEXT_PUBLIC_APP_URL + "/" + locale + "/accept-invite?token=" + encodeURIComponent(token);
}

export async function emailInvite(
  token: string,
  email: string,
  label: string,
  name?: string | null,
  locale: "en" | "ar" = "en",
) {
  const link = invitationLink(token, locale);
  const vars = {
    name: name ?? email,
    organization: label,
    inviter: "AJIX",
    link,
    expires: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  };
  const body = renderTemplate(
    "Hello {{name}},\n\nYou have been invited to {{organization}} on AJIX CRM.\n\nAccept the invitation: {{link}}\n\nThis link expires on {{expires}}.",
    vars,
  );
  const result = await sendEmail({
    to: email,
    subject: `Your AJIX CRM invitation — ${label}`,
    text: body.text,
    html: body.html,
  });
  return { link, emailed: result.status === "sent", delivery: result.status };
}
