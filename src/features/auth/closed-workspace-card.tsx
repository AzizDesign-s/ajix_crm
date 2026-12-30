"use client";
import { Mail, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { contactFromClosedWorkspace } from "./closed-workspace-actions";
import type { ClosedWorkspace } from "./closed-workspace-model";

/** Everything a customer needs when their workspace is closed: why, what is unpaid, and a way to write to AJIX. */
export function ClosedWorkspaceCard({ workspace }: { workspace: ClosedWorkspace }) {
  const t = useTranslations("closedWorkspace");
  const locale = useLocale();
  const { run, pending } = useAction();
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const messages = workspace.ticket?.messages ?? [];
  const send = () => {
    if (message.trim().length < 5) {
      setError(t("tooShort"));
      return;
    }
    setError(undefined);
    void run(() => contactFromClosedWorkspace({ organization: workspace.id, message }), {
      successMessage: t("sent"),
      onSuccess: () => setMessage(""),
    });
  };
  return (
    <section
      aria-label={workspace.name}
      className="grid gap-4 rounded-2xl border border-border bg-surface p-4 text-start shadow-xs"
    >
      <div>
        <h2 className="font-semibold">
          <bdi>{workspace.name}</bdi>
        </h2>
        <p className="mt-1 text-sm text-muted">
          {t("state." + workspace.state)}
          {workspace.ended_at ? " · " + formatDate(workspace.ended_at, locale) : ""}
        </p>
      </div>
      {workspace.invoices?.length ? (
        <div>
          <h3 className="text-13 font-semibold">{t("unpaid")}</h3>
          <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
            {workspace.invoices.map((invoice) => (
              <li key={invoice.number} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-13">
                <span>
                  <bdi className="font-medium">{invoice.number}</bdi>
                  {invoice.due_date ? (
                    <span className="block text-muted">{t("due", { date: formatDate(invoice.due_date, locale) })}</span>
                  ) : null}
                </span>
                <strong className="tabular text-danger">
                  {formatCurrency(invoice.balance, invoice.currency, locale)}
                </strong>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {messages.length ? (
        <div>
          <h3 className="text-13 font-semibold">{t("conversation", { number: workspace.ticket?.number ?? "" })}</h3>
          <ol className="mt-2 grid gap-2">
            {messages.map((entry) => (
              <li
                key={entry.at}
                className={
                  "rounded-xl px-3 py-2 text-13 " +
                  (entry.mine ? "bg-surface-muted" : "border border-primary/20 bg-primary-soft")
                }
              >
                <p className="text-xs text-muted">
                  {entry.mine ? t("you") : t("ajix")} · {formatDateTime(entry.at, locale)}
                </p>
                <p dir="auto" className="mt-1 break-words whitespace-pre-wrap">
                  {entry.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <FormField label={t("message")} hint={t("messageHint")} error={error}>
        <Textarea rows={3} maxLength={4000} value={message} onChange={(event) => setMessage(event.target.value)} />
      </FormField>
      <div className="flex flex-wrap items-center gap-3">
        <Button loading={pending} onClick={send}>
          <Send aria-hidden />
          {t("send")}
        </Button>
        {workspace.support_email ? (
          <a
            href={"mailto:" + workspace.support_email}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <Mail aria-hidden className="size-4" />
            <bdi>{workspace.support_email}</bdi>
          </a>
        ) : null}
      </div>
    </section>
  );
}
