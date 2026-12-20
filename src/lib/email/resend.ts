import "server-only";
import { Resend } from "resend";
import { integrations, serverEnv } from "@/config/server-env";
import { logger } from "@/lib/logger";

export type SendResult =
  { status: "sent"; id: string } | { status: "not_configured" } | { status: "failed"; error: string };

export type EmailInput = {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachments?: { filename: string; content: Buffer }[];
};

let client: Resend | null = null;

/** Sends a transactional email through Resend when configured; otherwise reports not_configured (never fakes delivery). */
export async function sendEmail(input: EmailInput, idempotencyKey?: string): Promise<SendResult> {
  if (!integrations.email) return { status: "not_configured" };
  client ??= new Resend(serverEnv.RESEND_API_KEY);
  try {
    const { data, error } = await client.emails.send(
      {
        from: serverEnv.EMAIL_FROM!,
        to: [input.to],
        subject: input.subject,
        text: input.text,
        html: input.html,
        replyTo: input.replyTo,
        attachments: input.attachments?.map((a) => ({ filename: a.filename, content: a.content })),
      },
      idempotencyKey ? { idempotencyKey } : undefined,
    );
    if (error || !data) {
      logger.warn("resend error", { error: error?.message });
      return { status: "failed", error: error?.message ?? "Unknown error" };
    }
    return { status: "sent", id: data.id };
  } catch (error) {
    logger.error("resend exception", { error: String(error) });
    return { status: "failed", error: "Email provider unavailable" };
  }
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Renders {{variable}} placeholders. Values are escaped for HTML output. */
export function renderTemplate(template: string, vars: Record<string, string | null | undefined>) {
  const text = template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => vars[key] ?? "");
  const html = escapeHtml(template)
    .replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => escapeHtml(vars[key] ?? ""))
    .replace(/\n/g, "<br>");
  return {
    text,
    html: `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.6;color:#0f172a">${html}</div>`,
  };
}

export const TEMPLATE_VARIABLES = [
  "first_name",
  "last_name",
  "full_name",
  "company",
  "sender_name",
  "organization",
] as const;
