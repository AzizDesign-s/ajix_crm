"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { resolveDuplicateAction } from "./actions";
import { confirmDuplicateMerge, readDuplicateMergePlan } from "./duplicate-merge-action";

type Result = Awaited<ReturnType<typeof readDuplicateMergePlan>>;
export function DuplicateActions({
  candidateId,
  canMerge,
  disabled,
}: {
  candidateId: string;
  canMerge: boolean;
  disabled: boolean;
}) {
  const t = useTranslations("duplicates");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, start] = useTransition();
  const plan = result?.ok ? result.data : null;
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || pending}
        onClick={() => void run(() => resolveDuplicateAction(candidateId, "not_duplicate"))}
      >
        {t("notDuplicate")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || pending}
        onClick={() => void run(() => resolveDuplicateAction(candidateId, "archive_record"))}
      >
        {t("archiveRecord")}
      </Button>
      {canMerge ? (
        <Button
          size="sm"
          disabled={disabled || pending || loading}
          onClick={() => {
            setOpen(true);
            setResult(null);
            start(async () => {
              try {
                setResult(await readDuplicateMergePlan(candidateId));
              } catch {
                setResult({ ok: false, error: t("planUnavailable") });
              }
            });
          }}
        >
          {t("previewMerge")}
        </Button>
      ) : null}
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next);
        }}
        size="sm"
        title={t("previewMerge")}
        description={t("manualDescription")}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            {plan?.blocked === null ? (
              <Button
                loading={pending}
                onClick={() =>
                  void run(() => confirmDuplicateMerge(candidateId, plan.revision), { onSuccess: () => setOpen(false) })
                }
              >
                {t("confirmMerge")}
              </Button>
            ) : null}
          </>
        }
      >
        {loading ? (
          <p role="status">{tc("loading")}</p>
        ) : result?.ok === false ? (
          <p role="alert">{result.error}</p>
        ) : plan?.blocked ? (
          <p role="status">{t(`blocked_${plan.blocked}`)}</p>
        ) : plan ? (
          <div className="space-y-2">
            <p>{t("targetRule")}</p>
            {plan.fields.length ? (
              <ul className="list-disc space-y-1 ps-5">
                {plan.fields.map((field) => (
                  <li key={field}>{t(`mergeFields.${field}`)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">{t("noCopiedFields")}</p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
