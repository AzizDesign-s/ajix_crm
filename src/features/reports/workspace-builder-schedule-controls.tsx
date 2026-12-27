"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { changeBuilderSchedule } from "./workspace-builder-schedule-action";
import {
  builderScheduleCopy,
  builderScheduleFrequency,
  type BuilderScheduleState,
} from "./workspace-builder-schedule-model";
export function BuilderScheduleControls({
  definition,
  state,
  locale,
}: {
  definition: string;
  state: BuilderScheduleState;
  locale: string;
}) {
  const copy = builderScheduleCopy(locale);
  const router = useRouter();
  const [frequency, setFrequency] = useState<"daily" | "weekly">("daily");
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  const apply = (enable: boolean) => {
    setNotice("");
    start(async () => {
      const outcome = await changeBuilderSchedule(
        enable ? { definition, enable: true, frequency } : { definition, enable: false },
      ).catch(() => "failed" as const);
      setNotice(copy[outcome]);
      if (outcome === "active" || outcome === "off") router.refresh();
    });
  };
  return (
    <div className="space-y-2">
      {state.status === "off" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={copy.frequency}
            value={frequency}
            onChange={(event) => {
              const parsed = builderScheduleFrequency.safeParse(event.target.value);
              if (parsed.success) setFrequency(parsed.data);
            }}
            options={[
              { value: "daily", label: copy.daily },
              { value: "weekly", label: copy.weekly },
            ]}
            disabled={pending}
          />
          <Button size="sm" type="button" disabled={pending} onClick={() => apply(true)}>
            {copy.enable}
          </Button>
        </div>
      ) : state.status === "active" ? (
        <Button size="sm" type="button" variant="outline" disabled={pending} onClick={() => apply(false)}>
          {copy.disable}
        </Button>
      ) : null}
      <p role="status" className={notice ? "text-sm" : "sr-only"}>
        {notice}
      </p>
    </div>
  );
}
