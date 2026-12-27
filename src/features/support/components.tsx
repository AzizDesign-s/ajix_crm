"use client";

import { MessageSquare, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { replyToTicket, revokeAccessGrant, updateTicket } from "./actions";
import { appendSupportReply, supportReplyTemplates } from "./reply-templates";
import { deskCopy } from "./desk-copy";
import { supportPriorities, supportTicketStates, type SupportPriority, type SupportStatus } from "./desk-model";

export function TicketReplyForm({
  ticketId,
  allowInternal = false,
  workspaceOrg,
}: {
  ticketId: string;
  allowInternal?: boolean;
  workspaceOrg?: string;
}) {
  const t = useTranslations("support");
  const locale = useLocale();
  const copy = deskCopy(locale);
  const templates = supportReplyTemplates(locale);
  const sendLabel = workspaceOrg ? (locale === "ar" ? "إرسال الرد" : "Send reply") : copy.sendReply;
  const { run, pending } = useAction();
  const [internal, setInternal] = useState(false);
  const [drafts, setDrafts] = useState({ public: "", private: "" });
  const mode = internal ? "private" : "public";
  return (
    <form
      className="space-y-3 border-t border-border pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || !drafts[mode].trim()) return;
        void run(() => replyToTicket(ticketId, drafts[mode], internal, workspaceOrg), {
          onSuccess: () => setDrafts((previous) => ({ ...previous, [mode]: "" })),
        });
      }}
    >
      {allowInternal ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("reply")}>
          <Button
            size="sm"
            variant={internal ? "outline" : "primary"}
            disabled={pending}
            aria-pressed={!internal}
            onClick={() => setInternal(false)}
          >
            <MessageSquare className="size-4" /> {copy.publicReply}
          </Button>
          <Button
            size="sm"
            variant={internal ? "primary" : "outline"}
            disabled={pending}
            aria-pressed={internal}
            onClick={() => setInternal(true)}
          >
            <Lock className="size-4" /> {t("internalNote")}
          </Button>
        </div>
      ) : null}
      {allowInternal && !internal ? (
        <FormField label={templates.label} hint={templates.hint}>
          <select
            aria-label={templates.label}
            value=""
            disabled={pending}
            className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm"
            onChange={(event) => {
              const body = templates.items.find((item) => item.id === event.target.value)?.body;
              if (body) setDrafts((previous) => ({ ...previous, public: appendSupportReply(previous.public, body) }));
            }}
          >
            <option value="" disabled>
              {templates.label}
            </option>
            {templates.items.map((item) => (
              <option
                key={item.id}
                value={item.id}
                disabled={appendSupportReply(drafts.public, item.body) === drafts.public}
              >
                {item.label}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}
      <FormField
        label={internal ? t("internalNote") : t("reply")}
        hint={internal ? copy.internalHint : copy.publicHint}
      >
        <Textarea
          rows={4}
          required
          maxLength={10000}
          disabled={pending}
          value={drafts[mode]}
          onChange={(e) => setDrafts((previous) => ({ ...previous, [mode]: e.target.value }))}
          className={internal ? "border-warning/40 bg-warning-soft" : undefined}
        />
      </FormField>
      <Button type="submit" loading={pending} disabled={!drafts[mode].trim()}>
        {internal ? copy.saveNote : sendLabel}
      </Button>
    </form>
  );
}

export function TicketControls({
  ticketId,
  status,
  priority,
  assignedTo,
  staff,
  staffError,
  resolution,
}: {
  ticketId: string;
  status: SupportStatus;
  priority: SupportPriority;
  assignedTo: string | null;
  staff: Option[];
  staffError: boolean;
  resolution: string | null;
}) {
  const t = useTranslations("support");
  const tc = useTranslations("common");
  const tp = useTranslations("priority");
  const copy = deskCopy(useLocale());
  const { run, pending } = useAction();
  const [current, setCurrent] = useState({ status, priority, assigned_to: assignedTo, resolution: resolution ?? "" });
  const [draft, setDraft] = useState(current);
  const patch = {
    ...(draft.status !== current.status ? { status: draft.status } : {}),
    ...(draft.priority !== current.priority ? { priority: draft.priority } : {}),
    ...(draft.assigned_to !== current.assigned_to ? { assigned_to: draft.assigned_to } : {}),
    ...(draft.resolution.trim() !== current.resolution.trim() ? { resolution: draft.resolution.trim() } : {}),
  };
  const changed = Object.keys(patch).length > 0;
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending || !changed) return;
        void run(() => updateTicket(ticketId, patch), { onSuccess: () => setCurrent(draft) });
      }}
    >
      <FormField label={tc("status")}>
        <Select
          disabled={pending}
          value={draft.status}
          onChange={(e) => setDraft({ ...draft, status: e.target.value as SupportStatus })}
          options={supportTicketStates.map((value) => ({ value, label: t(`statuses.${value}`) }))}
        />
      </FormField>
      <FormField label={tc("priority")}>
        <Select
          disabled={pending}
          value={draft.priority}
          onChange={(e) => setDraft({ ...draft, priority: e.target.value as SupportPriority })}
          options={supportPriorities.map((value) => ({ value, label: tp(value === "normal" ? "medium" : value) }))}
        />
      </FormField>
      <FormField label={t("assignee")} hint={staffError ? copy.staffUnavailable : undefined}>
        <Select
          disabled={pending || staffError}
          value={draft.assigned_to ?? ""}
          onChange={(e) => setDraft({ ...draft, assigned_to: e.target.value || null })}
          options={[
            { value: "", label: tc("unassigned") },
            ...(assignedTo && !staff.some((option) => option.value === assignedTo)
              ? [{ value: assignedTo, label: "—" }]
              : []),
            ...staff,
          ]}
        />
      </FormField>
      <FormField label={copy.resolution}>
        <Textarea
          rows={3}
          maxLength={2000}
          disabled={pending}
          value={draft.resolution}
          onChange={(e) => setDraft({ ...draft, resolution: e.target.value })}
        />
      </FormField>
      <Button type="submit" size="sm" loading={pending} disabled={!changed}>
        {copy.saved}
      </Button>
    </form>
  );
}

export function RevokeGrantButton({ id }: { id: string }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const copy = deskCopy(useLocale());
  const { run } = useAction();
  return (
    <ConfirmDialog
      trigger={
        <Button size="xs" variant="danger-outline">
          {t("revoke")}
        </Button>
      }
      title={copy.revokeTitle}
      body={copy.revokeExplain}
      destructive
      confirmLabel={t("revoke")}
      cancelLabel={tc("cancel")}
      onConfirm={() => run(() => revokeAccessGrant(id))}
    />
  );
}
