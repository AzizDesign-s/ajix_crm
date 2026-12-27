"use client";

import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select, type Option } from "@/components/ui/select";
import { saveWorkspaceLanding } from "./workspace-landing-action";
import type { LandingKey } from "./workspace-landing-model";

export function WorkspaceLandingControls({
  initial,
  options,
  orgId,
}: {
  initial: LandingKey;
  options: Option[];
  orgId: string;
}) {
  const t = useTranslations("workspaceLanding");
  const tc = useTranslations("common");
  const id = useId();
  const [pending, start] = useTransition();
  const [value, setValue] = useState<string>(initial);
  const [saved, setSaved] = useState<string>(initial);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            const result = await saveWorkspaceLanding(orgId, value);
            if (result.ok) setSaved(value);
            setStatus(result);
          } catch {
            setStatus({ ok: false, message: t("saveError") });
          }
        });
      }}
    >
      <label htmlFor={id} className="block text-sm font-medium">
        {t("destination")}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          id={id}
          options={options}
          value={value}
          disabled={pending}
          onChange={(e) => {
            setValue(e.target.value);
            setStatus(null);
          }}
        />
        <Button type="submit" disabled={pending || saved === value}>
          {tc("saveChanges")}
        </Button>
      </div>
      {status ? (
        <p role={status.ok ? "status" : "alert"} className={status.ok ? "text-sm text-muted" : "text-sm text-danger"}>
          {status.message}
        </p>
      ) : null}
    </form>
  );
}
