"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { directoryFields, employeeDirectoryDetailsSnapshot } from "./workspace-employee-directory-details-model";
import { saveEmployeeDirectoryDetails } from "./workspace-employee-directory-details-action";

export function WorkspaceEmployeeDirectoryDetails({ employee, raw }: { employee: string; raw: unknown }) {
  const t = useTranslations("workspaceEmployeeDirectoryDetails");
  const common = useTranslations("common");
  const [status, setStatus] = useState("");
  const [pending, submit] = useTransition();
  const parsed = employeeDirectoryDetailsSnapshot.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  const visible = directoryFields.filter((field) => Object.hasOwn(data.details, field));
  if (!visible.length) return null;
  const editable = new Set(data.editable_fields);

  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        <form
          key={data.revision}
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending || !editable.size) return;
            const form = new FormData(event.currentTarget);
            setStatus("");
            submit(async () => {
              try {
                setStatus(await saveEmployeeDirectoryDetails(form));
              } catch {
                setStatus("failed");
              }
            });
          }}
        >
          <input type="hidden" name="employee" value={employee} />
          <input type="hidden" name="revision" value={data.revision} />
          <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            {visible.map((field) =>
              editable.has(field) ? (
                <FormField key={field} label={t(field)}>
                  <Input
                    name={field}
                    defaultValue={data.details[field] ?? ""}
                    type={field === "work_phone" ? "tel" : "text"}
                    maxLength={field === "work_phone" ? 20 : 64}
                  />
                </FormField>
              ) : (
                <div key={field}>
                  <p className="text-xs text-muted">{t(field)}</p>
                  <p className="mt-1 text-sm break-words">
                    <bdi>{data.details[field] || t("notSet")}</bdi>
                  </p>
                </div>
              ),
            )}
          </fieldset>
          {editable.size ? (
            <Button type="submit" loading={pending}>
              {common("saveChanges")}
            </Button>
          ) : null}
          {status === "saved" ? (
            <p role="status" className="text-sm">
              {t(status)}
            </p>
          ) : null}
          {status === "invalid" || status === "duplicate" || status === "conflict" || status === "failed" ? (
            <p role="alert" className="text-sm text-danger">
              {t(status)}
            </p>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
