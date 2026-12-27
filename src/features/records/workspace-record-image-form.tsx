"use client";
import { useActionState, useId } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { saveWorkspaceRecordImage, type RecordImageStatus } from "./workspace-record-image-action";
import type { ImageKind } from "./workspace-record-image-model";
export function WorkspaceRecordImageForm({
  org,
  kind,
  id,
  revision,
  current,
  choices,
  limited,
}: {
  org: string;
  kind: ImageKind;
  id: string;
  revision: number;
  current: string | null;
  choices: { id: string; file_name: string }[];
  limited: boolean;
}) {
  const t = useTranslations("recordImage"),
    tc = useTranslations("common"),
    uid = useId();
  const [status, submit, pending] = useActionState<RecordImageStatus, FormData>(
    saveWorkspaceRecordImage.bind(null, org, kind, id, revision),
    "",
  );
  return (
    <form action={submit} className="min-w-0 space-y-2">
      <label htmlFor={uid} className="text-sm font-medium">
        {t("choose")}
      </label>
      <Select
        id={uid}
        name="attachment"
        className="max-w-full min-w-0"
        defaultValue={current ?? ""}
        options={[{ value: "", label: t("none") }, ...choices.map((x) => ({ value: x.id, label: x.file_name }))]}
        disabled={pending}
      />
      <p className="text-xs text-muted">{t("hint")}</p>
      {limited ? <p className="text-xs text-muted">{t("limited")}</p> : null}
      <Button type="submit" size="sm" loading={pending}>
        {tc("save")}
      </Button>
      {status ? (
        <p role={status === "saved" || status === "unchanged" ? "status" : "alert"} className="text-sm">
          {t(status)}
        </p>
      ) : null}
    </form>
  );
}
