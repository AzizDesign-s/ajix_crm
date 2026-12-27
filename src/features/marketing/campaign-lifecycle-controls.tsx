"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { changeCampaignLifecycle } from "./campaign-lifecycle-action";

export function CampaignLifecycleControls({
  id,
  owner,
  owners,
  archived,
  inUse,
}: {
  id: string;
  owner: string | null;
  owners: { value: string; label: string }[];
  archived: boolean;
  inUse: boolean;
}) {
  const t = useTranslations("campaignLifecycle");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [next, setNext] = useState(owner ?? "");
  const change = (action: "archive" | "restore" | "delete") =>
    void run(() => changeCampaignLifecycle({ campaign: id, action }));
  return (
    <div className="space-y-4">
      {!archived ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => changeCampaignLifecycle({ campaign: id, action: "owner", owner: next }));
          }}
        >
          <FormField label={tc("owner")}>
            <Select
              value={next}
              placeholder={t("noOwner")}
              options={owners}
              disabled={pending}
              onChange={(event) => setNext(event.target.value)}
            />
          </FormField>
          <Button type="submit" size="sm" disabled={pending || !next || next === owner}>
            {t("changeOwner")}
          </Button>
        </form>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <ConfirmDialog
          title={t(archived ? "restoreConfirm" : "archiveConfirm")}
          body={t(archived ? "restoreBody" : "archiveBody")}
          confirmLabel={t(archived ? "restore" : "archive")}
          cancelLabel={tc("cancel")}
          trigger={
            <Button type="button" size="sm" variant="outline" disabled={pending}>
              {t(archived ? "restore" : "archive")}
            </Button>
          }
          onConfirm={() => change(archived ? "restore" : "archive")}
        />
        {inUse ? (
          <p className="text-xs text-muted">{t("deleteInUse")}</p>
        ) : (
          <ConfirmDialog
            title={t("deleteConfirm")}
            body={t("deleteBody")}
            confirmLabel={t("delete")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button type="button" size="sm" variant="ghost" disabled={pending}>
                {t("delete")}
              </Button>
            }
            onConfirm={() => change("delete")}
          />
        )}
      </div>
    </div>
  );
}
