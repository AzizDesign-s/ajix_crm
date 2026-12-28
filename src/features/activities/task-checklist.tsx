"use client";
import { CheckCircle2, Circle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveTaskChecklist } from "./task-checklist-action";

export type TaskChecklistItem = { id: string; label: string; completed: boolean };
function Changes({ task, item }: { task: string; item?: TaskChecklistItem }) {
  const t = useTranslations("taskChecklist");
  const [result, action, pending] = useActionState(saveTaskChecklist.bind(null, task, item?.id ?? null), "");
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      {item ? (
        <input type="hidden" name="completed" value={item.completed ? "no" : "yes"} />
      ) : (
        <FormField label={t("label")} required className="min-w-44 flex-1">
          <Input name="label" maxLength={180} />
        </FormField>
      )}
      <Button type="submit" size="sm" variant={item ? "outline" : "primary"} loading={pending}>
        {item ? (item.completed ? t("reopen") : t("complete")) : t("add")}
      </Button>
      {result === "failed" ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {t("failed")}
        </p>
      ) : null}
    </form>
  );
}
export function TaskChecklist({
  task,
  items,
  editable,
}: {
  task: string;
  items: TaskChecklistItem[];
  editable: boolean;
}) {
  const t = useTranslations("taskChecklist");
  const done = items.filter((i) => i.completed).length;
  return (
    <div className="space-y-5">
      {items.length ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("progress", { done, total: items.length })}</p>
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
            <div
              className="h-full rounded-full bg-success transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </div>
        </div>
      ) : null}
      {items.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {item.completed ? (
                  <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
                ) : (
                  <Circle className="size-5 shrink-0 text-subtle" aria-hidden />
                )}
                <p className={cn("min-w-0 text-sm break-words", item.completed && "text-muted line-through")}>
                  <bdi>{item.label}</bdi>
                </p>
                <span className="sr-only">{t(item.completed ? "done" : "open")}</span>
              </div>
              {editable && <Changes task={task} item={item} />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("empty")}</p>
      )}
      {editable ? (
        items.length < 50 ? (
          <Changes task={task} />
        ) : (
          <p className="text-sm text-muted">{t("limit")}</p>
        )
      ) : (
        <p className="text-sm text-muted">{t("readOnly")}</p>
      )}
    </div>
  );
}
