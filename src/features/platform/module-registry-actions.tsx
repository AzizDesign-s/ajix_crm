"use client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { updateModuleRegistry } from "./actions";
import { operationsCopy } from "./operations-copy";

export function ModuleRegistryActions({
  moduleKey,
  name,
  available,
  system,
  blocked,
  description,
  workspaceCount,
  dependents,
}: {
  moduleKey: string;
  name: string;
  available: boolean;
  system: boolean;
  blocked: boolean;
  description: string;
  workspaceCount: number | null;
  dependents: string[];
}) {
  const locale = useLocale(),
    t = useTranslations("common"),
    c = operationsCopy(locale);
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(description);
  const action = available ? c.disable : c.enable;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setText(description);
          setOpen(true);
        }}
      >
        {c.editDescription}
      </Button>
      {!system ? (
        <ConfirmDialog
          trigger={
            <Button
              size="sm"
              variant={available ? "danger-outline" : "outline"}
              disabled={pending || (!available && blocked)}
            >
              {action}
            </Button>
          }
          title={action + " · " + name}
          body={
            <>
              {available ? c.disableHelp : c.enableHelp}{" "}
              {workspaceCount !== null ? c.using + ": " + workspaceCount + "." : c.usageUnknown + "."}
              {dependents.length ? " " + c.usedBy + ": " + dependents.join(", ") + "." : ""}
            </>
          }
          confirmLabel={action}
          cancelLabel={t("cancel")}
          destructive={available}
          onConfirm={() => run(() => updateModuleRegistry(moduleKey, { is_available: !available }))}
        />
      ) : null}
      <Modal
        open={open}
        onOpenChange={(o) => {
          if (!pending) setOpen(o);
        }}
        title={c.editDescription + " · " + name}
        description={c.describe}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              loading={pending}
              disabled={text.trim() === description.trim()}
              onClick={() =>
                void run(() => updateModuleRegistry(moduleKey, { description: text.trim() }), {
                  onSuccess: () => setOpen(false),
                })
              }
            >
              {t("save")}
            </Button>
          </>
        }
      >
        <FormField label={t("description")} hint={String(text.length) + " / 500"}>
          <Textarea value={text} rows={4} maxLength={500} onChange={(e) => setText(e.target.value)} />
        </FormField>
      </Modal>
    </div>
  );
}
