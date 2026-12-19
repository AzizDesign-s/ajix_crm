import { getTranslations } from "next-intl/server";
import { StatusBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, EmptyState, ErrorState } from "@/components/ui/feedback";
import { Link } from "@/i18n/navigation";
import { buildQueryString, type SearchParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";
import { TicketReplyForm } from "./components";
import { deskCopy } from "./desk-copy";

export async function TicketThread({
  ticketId,
  locale,
  timezone,
  staffView = false,
  canReply = !staffView,
  aside,
  messageLimit = 50,
  backHref,
  threadParams,
}: {
  ticketId: string;
  locale: string;
  timezone?: string;
  staffView?: boolean;
  canReply?: boolean;
  aside?: React.ReactNode;
  messageLimit?: number;
  backHref?: string;
  threadParams?: SearchParams;
}) {
  const t = await getTranslations("support");
  const tp = await getTranslations("priority");
  const copy = deskCopy(locale);
  const listHref = backHref ?? (staffView ? "/admin/support" : "/app/support");
  const back = (
    <Link href={listHref} className={buttonClass("outline")}>
      {copy.back}
    </Link>
  );
  const supabase = await createClient();
  const cap = Math.max(1, Math.min(250, messageLimit));
  let messageQuery = supabase
    .from("support_messages")
    .select("id, author_id, body, is_internal, created_at", { count: "exact" })
    .eq("ticket_id", ticketId);
  if (!staffView) messageQuery = messageQuery.eq("is_internal", false);
  const [{ data: ticket, error: ticketError }, { data: messages, count, error: messageError }] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("id, ticket_number, subject, category, priority, status, created_at")
      .eq("id", ticketId)
      .maybeSingle(),
    messageQuery.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(cap),
  ]);
  if (ticketError || messageError)
    return (
      <Card>
        <ErrorState title={copy.loadError} body={copy.loadHelp} action={back} />
      </Card>
    );
  if (!ticket)
    return (
      <Card>
        <EmptyState title={copy.ticketMissing} body={copy.ticketMissingHelp} action={back} />
      </Card>
    );
  const ordered = [...(messages ?? [])].reverse();
  const authorIds = [...new Set(ordered.map((message) => message.author_id).filter(Boolean))] as string[];
  const { data: authors } = authorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", authorIds)
    : { data: [] };
  const names = new Map((authors ?? []).map((author) => [author.id, author.full_name]));
  const path = staffView ? "/admin/support" : "/app/support";
  const limitHref =
    path + buildQueryString(threadParams ?? {}, { ticket: ticketId, messages: String(Math.min(cap + 50, 250)) });
  return (
    <div className={cn("grid gap-4", aside ? "lg:grid-cols-[minmax(0,1fr)_minmax(17rem,23rem)]" : "")}>
      <Card className="min-w-0">
        <CardHeader
          title={ticket.ticket_number + " · " + ticket.subject}
          description={
            t(`categories.${ticket.category}` as "categories.general") +
            " · " +
            tp(ticket.priority === "normal" ? "medium" : (ticket.priority as "low")) +
            " · " +
            formatDateTime(ticket.created_at, locale, timezone)
          }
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
          {cap < 250 && (count ?? 0) > cap ? (
            <Link href={limitHref} className={buttonClass("outline", "sm")}>
              {copy.older}
            </Link>
          ) : null}
          {!ordered.length ? <p className="text-sm text-muted">{copy.noMessages}</p> : null}
          {ordered.map((message) => (
            <article
              key={message.id}
              className={cn(
                "min-w-0 rounded-lg border p-3",
                message.is_internal ? "border-warning/40 bg-warning-soft" : "border-border",
              )}
            >
              <p className="mb-1 text-xs break-words text-muted">
                <strong className="text-foreground">{names.get(message.author_id) ?? copy.author}</strong> ·{" "}
                {formatDateTime(message.created_at, locale, timezone)}
                {message.is_internal ? " · " + t("internalNote") : ""}
              </p>
              <p className="text-sm break-words whitespace-pre-wrap" dir="auto">
                {message.body}
              </p>
            </article>
          ))}
          {ticket.status === "closed" ? (
            <Alert>{copy.reopen}</Alert>
          ) : !canReply ? (
            <Alert>{copy.readOnly}</Alert>
          ) : (
            <TicketReplyForm key={ticket.id} ticketId={ticket.id} allowInternal={staffView} />
          )}
        </CardBody>
      </Card>
      {aside}
    </div>
  );
}
