"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { replyToTicket, revokeAccessGrant, updateTicket } from "./actions";

export function TicketReplyForm({
  ticketId,
  allowInternal = false,
  disabled = false,
}: {
  ticketId: string;
  allowInternal?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("support");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [internal, setInternal] = useState(false);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        void run(() => replyToTicket(ticketId, String(new FormData(form).get("body") ?? ""), internal), {
          onSuccess: () => form.reset(),
        });
      }}
    >
      <Textarea name="body" rows={4} required disabled={disabled} aria-label={t("reply")} />
      <div className="flex items-center justify-between gap-3">
        {allowInternal ? (
          <Checkbox
            checked={internal}
            onCheckedChange={(v: boolean | "indeterminate") => setInternal(v === true)}
            label={t("internalNote")}
          />
        ) : (
          <span />
        )}
        <Button type="submit" loading={pending} disabled={disabled}>
          {tc("send")}
        </Button>
      </div>
    </form>
  );
}

export function TicketControls({
  ticketId,
  status,
  priority,
  assignedTo,
  staff,
}: {
  ticketId: string;
  status: string;
  priority: string;
  assignedTo: string | null;
  staff: Option[];
}) {
  const t = useTranslations("support");
  const tc = useTranslations("common");
  const tp = useTranslations("priority");
  const { run, pending } = useAction();
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-xs text-muted">
        {tc("status")}
        <Select
          disabled={pending}
          defaultValue={status}
          onChange={(e) => void run(() => updateTicket(ticketId, { status: e.target.value }))}
          options={["open", "in_progress", "waiting_on_customer", "resolved", "closed"].map((s) => ({
            value: s,
            label: t(`statuses.${s}` as "statuses.open"),
          }))}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        {tc("priority")}
        <Select
          disabled={pending}
          defaultValue={priority}
          onChange={(e) => void run(() => updateTicket(ticketId, { priority: e.target.value }))}
          options={["low", "normal", "high", "urgent"].map((p) => ({
            value: p,
            label: p === "normal" ? tp("medium") : tp(p as "low"),
          }))}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        {t("assignee")}
        <Select
          disabled={pending}
          defaultValue={assignedTo ?? ""}
          placeholder={tc("unassigned")}
          onChange={(e) => void run(() => updateTicket(ticketId, { assigned_to: e.target.value || null }))}
          options={staff}
        />
      </label>
    </div>
  );
}

export function RevokeGrantButton({ id }: { id: string }) {
  const t = useTranslations("settings");
  const { run, pending } = useAction();
  return (
    <Button size="xs" variant="danger-outline" loading={pending} onClick={() => void run(() => revokeAccessGrant(id))}>
      {t("revoke")}
    </Button>
  );
}
