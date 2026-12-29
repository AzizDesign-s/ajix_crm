"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { saveBranchPipeline } from "./branch-pipeline-action";

export function BranchPipelineForm({
  branch,
  name,
  current,
  options,
}: {
  branch: string;
  name: string;
  current: string;
  options: { value: string; label: string }[];
}) {
  const t = useTranslations("branchPipelines");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [next, setNext] = useState(current);
  return (
    <form
      className="flex min-w-0 flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => saveBranchPipeline({ branch, pipeline: next || null }));
      }}
    >
      <FormField label={t("label", { branch: name })}>
        <Select
          value={next}
          placeholder={t("default")}
          options={options}
          disabled={pending}
          onChange={(event) => setNext(event.target.value)}
        />
      </FormField>
      <Button type="submit" variant="outline" loading={pending} disabled={next === current}>
        {tc("save")}
      </Button>
    </form>
  );
}
