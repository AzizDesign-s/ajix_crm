"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Alert } from "@/components/ui/feedback";
import { useAction } from "@/hooks/use-action";
import { setWorkspaceReportingManager } from "./workspace-reporting-manager-action";

const candidate = z.object({ id: z.uuid(), name: z.string().nullable() });
const schema = z.object({
  manager: candidate.extend({ id: z.uuid().nullable() }).nullable(),
  editable: z.boolean(),
  candidates: z.array(candidate).max(51),
});

export function WorkspaceReportingManager({ employee, raw }: { employee: string; raw: unknown }) {
  const t = useTranslations("workspaceReportingManager");
  const { run, pending } = useAction();
  const [choice, setChoice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const parsed = schema.safeParse(raw);
  const current = parsed.success ? parsed.data.manager : null;
  const choices = parsed.success ? parsed.data.candidates.slice(0, 50) : [];
  const valid = Boolean(
    choice && (choice === "remove" ? current : choices.some((item) => item.id === choice && item.id !== current?.id)),
  );
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-4">
        {!parsed.success ? (
          <Alert tone="warning">{t("unavailable")}</Alert>
        ) : (
          <>
            <dl>
              <dt className="text-xs text-muted">{t("current")}</dt>
              <dd className="mt-1 text-sm font-medium">
                <bdi>{current ? (current.name ?? t("unnamedCurrent")) : t("notAssigned")}</bdi>
              </dd>
            </dl>
            {parsed.data.editable ? (
              <>
                {choices.length || current ? (
                  <FormField label={t("change")}>
                    <Select
                      value={choice}
                      disabled={pending}
                      placeholder={t("choose")}
                      options={[
                        ...(current ? [{ value: "remove", label: t("remove") }] : []),
                        ...choices
                          .filter((item) => item.id !== current?.id)
                          .map((item) => ({
                            value: item.id,
                            label: item.name ?? t("unnamed", { id: item.id.slice(0, 8) }),
                          })),
                      ]}
                      onChange={(event) => {
                        setChoice(event.target.value);
                        setConfirmed(false);
                      }}
                    />
                  </FormField>
                ) : (
                  <p className="text-sm text-muted">{t("noCandidates")}</p>
                )}
                {parsed.data.candidates.length > 50 ? <p className="text-xs text-muted">{t("limited")}</p> : null}
                {valid ? (
                  <Checkbox
                    label={t("confirm")}
                    checked={confirmed}
                    disabled={pending}
                    onCheckedChange={(value) => setConfirmed(value === true)}
                  />
                ) : null}
                {choices.length || current ? (
                  <Button
                    disabled={!valid || !confirmed}
                    loading={pending}
                    onClick={() =>
                      void run(
                        () =>
                          setWorkspaceReportingManager({
                            employee,
                            manager: choice === "remove" ? null : choice,
                            confirmed,
                          }),
                        {
                          refresh: true,
                          onSuccess: () => {
                            setChoice("");
                            setConfirmed(false);
                          },
                        },
                      )
                    }
                  >
                    {t("save")}
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
