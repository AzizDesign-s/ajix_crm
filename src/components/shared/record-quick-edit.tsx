"use client";

import { Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSaveFailure } from "@/hooks/use-save-failure";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { loadQuickEdit, saveQuickEdit } from "@/features/records/quick-edit-action";
import { changedQuickValues, QUICK_FIELDS, type QuickEditTable } from "@/features/records/quick-edit-model";

type Loaded = { updatedAt: string; values: Record<string, string> };

/** Loads the current values each time it opens, so it never edits stale list data. */
export function RecordQuickEditModal({
  table,
  id,
  onClose,
}: {
  table: QuickEditTable;
  id: string;
  onClose: () => void;
}) {
  const t = useTranslations("quickEdit");
  const tc = useTranslations("common");
  const tp = useTranslations("priority");
  const router = useRouter();
  const failed = useSaveFailure();
  const form = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  useEffect(() => {
    let current = true;
    void loadQuickEdit({ table, id })
      .then((result) => {
        if (!current) return;
        if (!result.ok) return setProblem(result.error);
        setLoaded(result.data);
        setDraft(result.data.values);
      })
      .catch(() => current && setProblem(tc("unknownError")));
    return () => {
      current = false;
    };
  }, [id, table, tc]);
  const changes = loaded ? changedQuickValues(loaded.values, draft) : {};
  const optionLabel = (field: string, value: string) =>
    field === "priority" ? tp(value as "low") : field === "status" ? tc(value as "active") : value;
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!loaded || !Object.keys(changes).length) return;
    setProblem("");
    setErrors({});
    start(async () => {
      try {
        const result = await saveQuickEdit({ table, id, expectedUpdatedAt: loaded.updatedAt, values: changes });
        if (!result.ok) {
          setErrors(result.fieldErrors ?? {});
          return setProblem(result.error);
        }
        toast.success(tc("saved"));
        router.refresh();
        onClose();
      } catch {
        setProblem(await failed());
      }
    });
  }
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("title")}
      description={t("description")}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form={form} loading={pending} disabled={!Object.keys(changes).length}>
            {tc("save")}
          </Button>
        </>
      }
    >
      {problem ? (
        <p role="alert" className="mb-3 text-sm text-danger">
          {problem}
        </p>
      ) : null}
      {loaded ? (
        <form id={form} onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          {Object.keys(loaded.values).map((name) => {
            const field = QUICK_FIELDS[table][name]!;
            const set = (value: string) => setDraft((current) => ({ ...current, [name]: value }));
            return (
              <FormField
                key={name}
                label={t(`field.${name}` as "field.phone")}
                required={field.required}
                error={errors[name]}
              >
                {field.type === "select" ? (
                  <Select
                    value={draft[name] ?? ""}
                    placeholder={field.required ? undefined : "—"}
                    options={(field.options ?? []).map((value) => ({ value, label: optionLabel(name, value) }))}
                    onChange={(event) => set(event.target.value)}
                  />
                ) : (
                  <Input
                    type={field.type}
                    step={field.type === "number" ? "any" : undefined}
                    maxLength={field.type === "number" ? undefined : 300}
                    dir={["email", "tel", "url"].includes(field.type) ? "ltr" : undefined}
                    value={draft[name] ?? ""}
                    onChange={(event) => set(event.target.value)}
                  />
                )}
              </FormField>
            );
          })}
        </form>
      ) : problem ? null : (
        <p role="status" className="text-sm text-muted">
          {tc("loading")}
        </p>
      )}
    </Modal>
  );
}

export function RecordQuickEditButton({ table, id }: { table: QuickEditTable; id: string }) {
  const t = useTranslations("quickEdit");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Zap aria-hidden />
        {t("title")}
      </Button>
      {open ? <RecordQuickEditModal table={table} id={id} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
