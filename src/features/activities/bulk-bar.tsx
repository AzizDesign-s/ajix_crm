"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { DateTimeInput } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { bulkActivityAction } from "@/features/records/actions";
import { useAction } from "@/hooks/use-action";

/** Changes several activities at once: who does them, when they are due, or that they are done. */
export function ActivityBulkBar({ ids, owners, onDone }: { ids: string[]; owners: Option[]; onDone: () => void }) {
  const t = useTranslations("activityBulk");
  const { run, pending } = useAction();
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [note, setNote] = useState("");
  const apply = (change: { owner_id?: string; due_at?: string; done?: true }) =>
    void run(() => bulkActivityAction({ ids, ...change }), {
      onSuccess: (result) => {
        if (result && result.updated < result.requested) {
          setNote(t("partly", { done: result.updated, total: result.requested }));
          return;
        }
        onDone();
      },
    });
  return (
    <section
      aria-label={t("label")}
      className="flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-border bg-primary-soft/40 px-4 py-3"
    >
      <p className="w-full text-sm font-medium" aria-live="polite">
        {t("selected", { count: ids.length })}
        {note ? <span className="ms-2 font-normal text-muted">{note}</span> : null}
      </p>
      {owners.length ? (
        <div className="flex flex-wrap items-end gap-2">
          <FormField label={t("owner")}>
            <Select
              options={owners}
              placeholder={t("chooseOwner")}
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            />
          </FormField>
          <Button variant="outline" disabled={!owner || pending} onClick={() => apply({ owner_id: owner })}>
            {t("reassign")}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <FormField label={t("due")}>
          <DateTimeInput value={due} onChange={(event) => setDue(event.target.value)} />
        </FormField>
        <Button
          variant="outline"
          disabled={!due || pending}
          onClick={() => apply({ due_at: new Date(due).toISOString() })}
        >
          {t("move")}
        </Button>
      </div>
      <Button variant="outline" disabled={pending} onClick={() => apply({ done: true })}>
        {t("done")}
      </Button>
      <Button variant="ghost" disabled={pending} onClick={onDone}>
        <X />
        {t("clear")}
      </Button>
    </section>
  );
}
