"use client";

import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { saveLeadBranch, type BranchActionStatus } from "./lead-branch-action";

type Branch = { id: string; name: string; code: string };
export function LeadBranchForm({
  org,
  lead,
  revision,
  current,
  choices,
  hasMore,
}: {
  org: string;
  lead: string;
  revision: number;
  current: (Branch & { archived: boolean }) | null;
  choices: Branch[];
  hasMore: boolean;
}) {
  const t = useTranslations("leadBranch");
  const id = useId();
  const [result, submit, pending] = useActionState<BranchActionStatus, FormData>(
    saveLeadBranch.bind(null, org, lead, revision),
    "",
  );
  const options = [
    { value: "", label: t("none") },
    ...(current && !choices.some((c) => c.id === current.id)
      ? [{ value: current.id, label: current.name + " (" + current.code + ")", disabled: current.archived }]
      : []),
    ...choices.map((c) => ({ value: c.id, label: c.name + " (" + c.code + ")" })),
  ];
  return (
    <form action={submit} className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {t("select")}
      </label>
      <Select id={id} name="branch" defaultValue={current?.id ?? ""} options={options} disabled={pending} />
      {hasMore ? <p className="text-xs text-muted">{t("limited")}</p> : null}
      <Button type="submit" size="sm" loading={pending}>
        {t("save")}
      </Button>
      {result ? (
        <p role={result === "saved" || result === "unchanged" ? "status" : "alert"} className="text-sm">
          {t(result)}
        </p>
      ) : null}
    </form>
  );
}
