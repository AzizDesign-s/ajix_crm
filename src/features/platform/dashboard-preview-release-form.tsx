"use client";

import { useState, useTransition } from "react";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Select } from "@/components/ui/select";
import { useRouter } from "@/i18n/navigation";
import { updateDashboardPreviewRelease } from "./dashboard-preview-release-actions";
import { dashboardPreviewCopy } from "./dashboard-preview-release-copy";
import { releaseMode, releaseModes, type releaseState } from "./dashboard-preview-release-model";

export function DashboardPreviewReleaseForm({
  locale,
  policy,
}: {
  locale: string;
  policy: z.infer<typeof releaseState>;
}) {
  const c = dashboardPreviewCopy(locale);
  const router = useRouter();
  const [mode, setMode] = useState(policy.mode);
  const [result, setResult] = useState<Awaited<ReturnType<typeof updateDashboardPreviewRelease>>>();
  const [pending, startTransition] = useTransition();
  function submit(data: FormData) {
    startTransition(async () => {
      const status = await updateDashboardPreviewRelease(data);
      setResult(status);
      if (status === "saved") router.refresh();
    });
  }
  return (
    <div className="space-y-4">
      <form action={submit} className="space-y-3">
        <input type="hidden" name="revision" value={policy.revision} />
        <fieldset disabled={pending} className="space-y-3">
          <label className="block text-sm">
            {c.mode}
            <Select
              name="mode"
              value={mode}
              onChange={(e) => setMode(releaseMode.parse(e.target.value))}
              options={releaseModes.map((value) => ({ value, label: c.modes[value] }))}
            />
          </label>
          {mode === "allowlist" ? (
            <label className="block space-y-1 text-sm">
              <span>{c.targets}</span>
              <textarea
                name="targets"
                dir="ltr"
                maxLength={2500}
                required
                defaultValue={policy.targets.join("\n")}
                rows={3}
                className="block w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-sm"
                aria-describedby="release-targets-help"
              />
              <span id="release-targets-help" className="block text-xs text-muted">
                {c.targetsHelp}
              </span>
            </label>
          ) : null}
          {mode === "all" ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" value="yes" required />
              {c.confirmAll}
            </label>
          ) : null}
          <Button type="submit" disabled={pending}>
            {c.save}
          </Button>
        </fieldset>
      </form>
      {policy.previous_mode ? (
        <form action={submit} className="border-t border-border pt-3">
          <input type="hidden" name="revision" value={policy.revision} />
          <input type="hidden" name="intent" value="rollback" />
          <fieldset disabled={pending} className="space-y-3">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="confirm" value="yes" required />
              {c.confirmRollback}
            </label>
            <Button type="submit" variant="outline" disabled={pending}>
              {c.rollback}
            </Button>
          </fieldset>
        </form>
      ) : null}
      {result ? <Alert tone={result === "saved" ? "success" : "danger"}>{c.results[result]}</Alert> : null}
    </div>
  );
}
