"use client";
import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { saveDealCompetitors, type CompetitorStatus } from "./deal-competitor-action";
export function DealCompetitorForm({
  org,
  id,
  revision,
  names,
}: {
  org: string;
  id: string;
  revision: number;
  names: string[];
}) {
  const t = useTranslations("dealCompetitors"),
    tc = useTranslations("common"),
    input = useId();
  const [result, submit, pending] = useActionState<CompetitorStatus, FormData>(
    saveDealCompetitors.bind(null, org, id, revision),
    "",
  );
  return (
    <form action={submit} className="space-y-2">
      <label htmlFor={input} className="block text-sm font-medium">
        {t("names")}
      </label>
      <Textarea
        id={input}
        name="names"
        defaultValue={names.join("\n")}
        maxLength={1500}
        rows={4}
        disabled={pending}
        aria-describedby={input + "-hint"}
      />
      <p id={input + "-hint"} className="text-xs text-muted">
        {t("hint")}
      </p>
      <Button type="submit" size="sm" loading={pending}>
        {tc("save")}
      </Button>
      {result ? (
        <p role={result === "saved" || result === "unchanged" ? "status" : "alert"} className="text-sm">
          {t(result)}
        </p>
      ) : null}
    </form>
  );
}
