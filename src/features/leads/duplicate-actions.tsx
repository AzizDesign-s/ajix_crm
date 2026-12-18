"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { resolveDuplicateAction } from "./actions";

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
  const { run, pending } = useAction();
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
        <Tooltip content={t("mergeHint")}>
          <Button
            size="sm"
            disabled={disabled || pending}
            onClick={() => void run(() => resolveDuplicateAction(candidateId, "merge_into_match"))}
          >
            {t("merge")}
          </Button>
        </Tooltip>
      ) : null}
    </div>
  );
}
