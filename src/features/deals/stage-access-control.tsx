"use client";
import { Lock, LockOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { saveStageAccess } from "./stage-access-action";

/** Chooses which roles may move a deal into one stage. */
export function StageAccessControl({
  stage,
  roles,
  allowed,
}: {
  stage: { id: string; name: string };
  roles: { id: string; name: string }[];
  /** Undefined when the stage is open to everyone. */
  allowed: string[] | undefined;
}) {
  const t = useTranslations("stageAccess");
  const c = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [limited, setLimited] = useState(Boolean(allowed));
  const [chosen, setChosen] = useState<string[]>(allowed ?? []);
  const change = (next: boolean) => {
    if (next) {
      setLimited(Boolean(allowed));
      setChosen(allowed ?? []);
    }
    setOpen(next);
  };
  return (
    <>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label={t(allowed ? "openLimited" : "open", { name: stage.name })}
        title={t(allowed ? "limited" : "everyone")}
        onClick={() => change(true)}
      >
        {allowed ? <Lock className="text-warning" /> : <LockOpen />}
      </Button>
      <Modal
        open={open}
        onOpenChange={change}
        title={t("title", { name: stage.name })}
        description={t("description")}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => change(false)}>
              {c("cancel")}
            </Button>
            <Button
              type="button"
              loading={pending}
              onClick={() =>
                void run(() => saveStageAccess({ stage: stage.id, roles: limited ? chosen : null }), {
                  onSuccess: () => setOpen(false),
                })
              }
            >
              {c("save")}
            </Button>
          </>
        }
      >
        <fieldset className="space-y-3 text-sm">
          <legend className="sr-only">{t("description")}</legend>
          {[false, true].map((value) => (
            <label key={String(value)} className="flex items-center gap-2">
              <input
                type="radio"
                name={"stage-access-" + stage.id}
                checked={limited === value}
                onChange={() => setLimited(value)}
              />
              {t(value ? "limited" : "everyone")}
            </label>
          ))}
          {limited ? (
            <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border border-border p-3">
              {roles.length ? null : <p className="text-muted">{t("noRoles")}</p>}
              {roles.map((role) => (
                <label key={role.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={chosen.includes(role.id)}
                    onChange={(event) =>
                      setChosen((ids) =>
                        event.target.checked ? [...ids, role.id] : ids.filter((id) => id !== role.id),
                      )
                    }
                  />
                  <bdi>{role.name}</bdi>
                </label>
              ))}
            </div>
          ) : null}
          {limited ? <p className="text-xs text-muted">{t("note")}</p> : null}
        </fieldset>
      </Modal>
    </>
  );
}
