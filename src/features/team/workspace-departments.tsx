"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { Input, Textarea } from "@/components/ui/input";
import { changeWorkspaceDepartment } from "./workspace-department-action";

export type WorkspaceDepartment = {
  id: string;
  name: string;
  description: string | null;
  head_membership_id: string | null;
  archived_at: string | null;
};
type Member = { id: string; name: string; active: boolean };

function Editor({ department, members }: { department?: WorkspaceDepartment; members: Member[] }) {
  const t = useTranslations("workspaceDepartments");
  const [result, submit, pending] = useActionState(changeWorkspaceDepartment.bind(null, department?.id ?? null), "");
  const archived = Boolean(department?.archived_at);
  return (
    <div className="space-y-3 p-4">
      {!archived && (
        <form action={submit} className="space-y-3">
          <input type="hidden" name="mode" value="save" />
          <FormField label={t("name")} required>
            <Input name="name" maxLength={80} defaultValue={department?.name} />
          </FormField>
          <FormField label={t("head")} hint={t("headHint")}>
            <select
              name="head"
              className={fieldClass + " h-9"}
              defaultValue={
                members.some((m) => m.active && m.id === department?.head_membership_id)
                  ? (department?.head_membership_id ?? "")
                  : ""
              }
            >
              <option value="">{t("none")}</option>
              {members
                .filter((m) => m.active)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </FormField>
          <FormField label={t("description")}>
            <Textarea name="description" maxLength={300} defaultValue={department?.description ?? ""} />
          </FormField>
          <Button size="sm" type="submit" loading={pending}>
            {department ? t("save") : t("create")}
          </Button>
        </form>
      )}
      {department && (
        <form action={submit} className="space-y-3 border-t border-border pt-3">
          <input type="hidden" name="mode" value={archived ? "reactivate" : "archive"} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required name="confirm" value="yes" />
            {archived ? t("confirmReactivate") : t("confirmArchive")}
          </label>
          <Button size="sm" type="submit" variant="outline" loading={pending}>
            {archived ? t("reactivate") : t("archive")}
          </Button>
        </form>
      )}
      {result === "saved" ? (
        <p role="status" className="text-sm">
          {t("saved")}
        </p>
      ) : result === "failed" ? (
        <p role="alert" className="text-sm text-danger">
          {t("failed")}
        </p>
      ) : null}
    </div>
  );
}
export function WorkspaceDepartments({
  departments,
  members,
  writable,
}: {
  departments: WorkspaceDepartment[] | null;
  members: Member[];
  writable: boolean;
}) {
  const t = useTranslations("workspaceDepartments");
  return (
    <Card>
      <CardHeader title={t("title")} description={t("summary")} />
      <CardBody className="space-y-3">
        {departments === null ? (
          <p role="status" className="text-sm">
            {t("unavailable")}
          </p>
        ) : (
          <>
            {writable && (
              <details className="rounded-lg border border-border">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{t("new")}</summary>
                <Editor members={members} />
              </details>
            )}
            {!departments.length && <p className="text-sm text-muted">{t("empty")}</p>}
            {departments.map((d) => (
              <section key={d.id} className="rounded-lg border border-border">
                <div className="space-y-2 px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold break-all">{d.name}</h3>
                    <Badge>{d.archived_at ? t("archived") : t("active")}</Badge>
                  </div>
                  {d.description && <p className="text-sm break-words text-muted">{d.description}</p>}
                  <p className="text-xs text-muted">
                    {t("head")}: {members.find((m) => m.id === d.head_membership_id)?.name || t("none")}
                  </p>
                </div>
                {writable && (
                  <details className="border-t border-border">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                      {d.archived_at ? t("reactivate") : t("manage")}
                    </summary>
                    <Editor
                      key={d.name + String(d.archived_at) + d.description + d.head_membership_id}
                      department={d}
                      members={members}
                    />
                  </details>
                )}
              </section>
            ))}
          </>
        )}
      </CardBody>
    </Card>
  );
}
