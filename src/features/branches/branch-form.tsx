"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TIMEZONES } from "@/config/site";
import { useAction } from "@/hooks/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import { mutateWorkspaceBranch } from "./actions";
import type { Branch, BranchMember } from "./workspace-branches";

/** The details of one branch. Without a branch it adds a new one and then returns to the directory. */
export function BranchForm({
  branch,
  members,
  timezone,
  onSaved,
}: {
  branch?: Branch;
  members: BranchMember[];
  timezone: string;
  onSaved?: () => void;
}) {
  const t = useTranslations("workspaceBranches");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run, pending } = useAction();
  const [draft, setDraft] = useState({
    id: branch?.id ?? null,
    code: branch?.code ?? "",
    name: branch?.name ?? "",
    address: branch?.address ?? "",
    timezone: branch?.timezone ?? timezone,
    manager: branch?.manager_user_id ?? "",
  });
  const update = (key: keyof typeof draft, value: string) => setDraft((old) => ({ ...old, [key]: value }));
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => mutateWorkspaceBranch({ ...draft, manager: draft.manager || null, kind: "save" }), {
          onSuccess: () => (onSaved ? onSaved() : router.push("/app/branches")),
        });
      }}
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <FormField label={t("name")} required>
          <Input value={draft.name} maxLength={120} onChange={(event) => update("name", event.target.value)} />
        </FormField>
        <FormField label={t("code")} hint={t("codeHint")} required>
          <Input value={draft.code} maxLength={24} onChange={(event) => update("code", event.target.value)} />
        </FormField>
      </div>
      <FormField label={t("address")}>
        <Textarea
          rows={2}
          value={draft.address}
          maxLength={500}
          onChange={(event) => update("address", event.target.value)}
        />
      </FormField>
      <FormField label={t("timezone")} required>
        <Select
          options={[...new Set([draft.timezone, ...TIMEZONES])].map((zone) => ({ value: zone, label: zone }))}
          value={draft.timezone}
          onChange={(event) => update("timezone", event.target.value)}
        />
      </FormField>
      <FormField label={t("manager")}>
        <Select
          placeholder={t("none")}
          options={members.map((member) => ({ value: member.user_id, label: member.name }))}
          value={draft.manager}
          onChange={(event) => update("manager", event.target.value)}
        />
      </FormField>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button type="submit" loading={pending} disabled={draft.name.trim().length < 2 || draft.code.trim().length < 2}>
          {t("save")}
        </Button>
        {onSaved ? null : (
          <Link href="/app/branches" className={buttonClass("ghost")}>
            {tc("cancel")}
          </Link>
        )}
      </div>
    </form>
  );
}
