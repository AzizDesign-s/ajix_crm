import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { TicketReplyForm } from "./components";

/** Ticket conversation. Internal notes are only returned by RLS to platform support staff. */
export async function TicketThread({
  ticketId,
  locale,
  timezone,
  staffView = false,
  aside,
}: {
  ticketId: string;
  locale: string;
  timezone?: string;
  staffView?: boolean;
  aside?: React.ReactNode;
}) {
  const t = await getTranslations("support");
  const supabase = await createClient();
  const [{ data: ticket }, { data: messages }] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("id, ticket_number, subject, category, priority, status, created_at")
      .eq("id", ticketId)
      .maybeSingle(),
    supabase
      .from("support_messages")
      .select("id, author_id, body, is_internal, created_at")
      .eq("ticket_id", ticketId)
      .order("created_at"),
  ]);
  if (!ticket) return null;
  const authorIds = [...new Set((messages ?? []).map((m) => m.author_id).filter(Boolean))] as string[];
  const { data: authors } = authorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", authorIds)
    : { data: [] };
  const name = new Map((authors ?? []).map((a) => [a.id, a.full_name ?? a.email]));
  return (
    <div className={cn("grid gap-4", aside ? "lg:grid-cols-[1fr_280px]" : "")}>
      <Card>
        <CardHeader
          title={`${ticket.ticket_number} · ${ticket.subject}`}
          description={`${t(`categories.${ticket.category}` as "categories.general")} · ${formatDateTime(ticket.created_at, locale, timezone)}`}
          actions={
            <StatusBadge
              status={
                ticket.status === "resolved" || ticket.status === "closed"
                  ? "completed"
                  : ticket.status === "waiting_on_customer"
                    ? "pending"
                    : "active"
              }
              label={t(`statuses.${ticket.status}` as "statuses.open")}
            />
          }
        />
        <CardBody className="space-y-3">
          {(messages ?? []).map((m) => (
            <div
              key={m.id}
              className={cn(
                "rounded-lg border p-3",
                m.is_internal ? "border-warning/40 bg-warning-soft" : "border-border",
              )}
            >
              <p className="mb-1 text-xs text-muted">
                <span className="font-medium text-foreground">{(m.author_id && name.get(m.author_id)) ?? "—"}</span> ·{" "}
                {formatDateTime(m.created_at, locale, timezone)}
                {m.is_internal ? ` · ${t("internalNote")}` : ""}
              </p>
              <p className="text-sm whitespace-pre-wrap">{m.body}</p>
            </div>
          ))}
          <TicketReplyForm
            ticketId={ticket.id}
            allowInternal={staffView}
            disabled={ticket.status === "closed" && !staffView}
          />
        </CardBody>
      </Card>
      {aside}
    </div>
  );
}
