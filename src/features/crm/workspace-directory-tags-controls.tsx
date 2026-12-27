"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { updateDirectoryTag, type TagStatus } from "./workspace-directory-tags-action";

type Tag = { id: string; name: string };

export function DirectoryTagControls({
  entity,
  id,
  assigned,
  choices,
  canEdit,
}: {
  entity: "contact" | "company";
  id: string;
  assigned: Tag[];
  choices: Tag[];
  canEdit: boolean;
}) {
  const t = useTranslations("directoryTags");
  const [status, submit, pending] = useActionState<TagStatus, FormData>(updateDirectoryTag.bind(null, entity, id), "");
  return (
    <div className="space-y-3">
      {assigned.length ? (
        <ul className="flex flex-wrap gap-2">
          {assigned.slice(0, 100).map((tag) => (
            <li key={tag.id} className="flex max-w-full flex-wrap items-center gap-1">
              <Badge>
                <bdi className="break-all">{tag.name}</bdi>
              </Badge>
              {canEdit ? (
                <form action={submit}>
                  <input type="hidden" name="tag" value={tag.id} />
                  <input type="hidden" name="operation" value="remove" />
                  <Button
                    type="submit"
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={t("removeNamed", { name: tag.name })}
                  >
                    {t("remove")}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("empty")}</p>
      )}
      {assigned.length > 100 ? <p className="text-xs text-muted">{t("bounded")}</p> : null}
      {canEdit && choices.length ? (
        <form action={submit} className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm">
            <span>{t("choose")}</span>
            <Select
              name="tag"
              defaultValue=""
              required
              disabled={pending}
              placeholder={t("placeholder")}
              options={choices.slice(0, 100).map((tag) => ({ value: tag.id, label: tag.name }))}
            />
          </label>
          <input type="hidden" name="operation" value="add" />
          <Button type="submit" size="sm" disabled={pending}>
            {t("add")}
          </Button>
          {choices.length > 100 ? <p className="w-full text-xs text-muted">{t("bounded")}</p> : null}
        </form>
      ) : null}
      {canEdit && !choices.length ? (
        <p className="text-xs text-muted">{t(assigned.length ? "allAssigned" : "noCatalog")}</p>
      ) : null}
      {status ? (
        <p role={status === "failed" || status === "limit" ? "alert" : "status"} className="text-sm">
          {t(status)}
        </p>
      ) : null}
    </div>
  );
}
