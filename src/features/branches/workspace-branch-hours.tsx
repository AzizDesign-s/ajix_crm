"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Disclosure } from "@/components/ui/disclosure";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { branchHours } from "./workspace-branch-hours-model";
import { changeBranchHours } from "./workspace-branch-hours-action";
const week = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export function WorkspaceBranchHours({
  id,
  revision,
  raw,
  writable,
}: {
  id: string;
  revision: string;
  raw: unknown;
  writable: boolean;
}) {
  const t = useTranslations("workspaceBranchHours"),
    daysCopy = useTranslations("workspaceBusinessHours"),
    tc = useTranslations("common"),
    router = useRouter();
  const parsed = branchHours.safeParse(raw),
    schedule = parsed.success ? parsed.data : null;
  const [selected, setSelected] = useState(schedule?.days ?? [0, 1, 2, 3, 4]),
    [start, setStart] = useState(schedule?.start ?? "09:00"),
    [end, setEnd] = useState(schedule?.end ?? "18:00");
  const [status, setStatus] = useState<"saved" | "invalid" | "stale" | "unavailable" | null>(null),
    [pending, transition] = useTransition();
  const save = (operation: "override" | "inherit") =>
    new Promise<boolean>((resolve) =>
      transition(async () => {
        try {
          const r = await changeBranchHours(
            operation === "inherit"
              ? { operation, id, expected: revision }
              : { operation, id, expected: revision, days: selected, start, end },
          );
          setStatus(r.status);
          if (r.status === "saved") router.refresh();
          resolve(r.status === "saved");
        } catch {
          setStatus("unavailable");
          resolve(false);
        }
      }),
    );
  return (
    <div className="w-full space-y-1.5">
      <p className="flex items-center gap-2 text-sm font-medium">
        <Clock className="size-4 text-muted" aria-hidden />
        {t("title")}
      </p>
      {raw === null ? (
        <p className="ps-6 text-sm text-muted">{t("inherited")}</p>
      ) : schedule ? (
        <p className="ps-6 text-sm text-muted">
          <bdi>
            {schedule.start} - {schedule.end}
          </bdi>{" "}
          ·{" "}
          {week
            .filter((_, i) => schedule.days.includes(i))
            .map((k) => daysCopy(k))
            .join(", ")}
        </p>
      ) : (
        <p role="status" className="text-xs text-muted">
          {t("unavailable")}
        </p>
      )}
      {writable ? (
        <Disclosure label={t("configure")}>
          <p className="mb-3 text-xs text-muted">{t("description")}</p>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save("override");
            }}
          >
            <fieldset>
              <legend className="mb-1 text-xs">{daysCopy("workingDays")}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {week.map((k, i) => (
                  <Checkbox
                    key={k}
                    label={daysCopy(k)}
                    checked={selected.includes(i)}
                    disabled={pending}
                    onCheckedChange={(v) =>
                      setSelected((old) => (v === true ? [...new Set([...old, i])] : old.filter((d) => d !== i)))
                    }
                  />
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-2">
              <FormField label={daysCopy("opening")}>
                <Input
                  type="time"
                  value={start}
                  required
                  disabled={pending}
                  onChange={(e) => setStart(e.target.value)}
                />
              </FormField>
              <FormField label={daysCopy("closing")}>
                <Input type="time" value={end} required disabled={pending} onChange={(e) => setEnd(e.target.value)} />
              </FormField>
            </div>
            <Button type="submit" loading={pending} size="sm">
              {t("save")}
            </Button>
          </form>
          {schedule ? (
            <ConfirmDialog
              title={t("reset")}
              body={t("resetConfirm")}
              confirmLabel={t("reset")}
              cancelLabel={tc("cancel")}
              trigger={
                <Button type="button" size="sm" variant="outline" className="mt-2" disabled={pending}>
                  {t("reset")}
                </Button>
              }
              onConfirm={() => save("inherit")}
            >
              {status && status !== "saved" ? (
                <p role="status" className="text-xs text-danger">
                  {t(status)}
                </p>
              ) : null}
            </ConfirmDialog>
          ) : null}
          {status ? (
            <p role="status" className={status === "saved" ? "text-xs text-muted" : "text-xs text-danger"}>
              {t(status)}
            </p>
          ) : null}
        </Disclosure>
      ) : null}
    </div>
  );
}
