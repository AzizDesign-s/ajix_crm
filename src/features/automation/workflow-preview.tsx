"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { AutomationValue } from "./builder";
import { previewAutomation } from "./workflow-preview-model";

export function WorkflowPreview({
  value,
  members,
  templates,
  tags,
  choices,
}: {
  value: AutomationValue;
  members: readonly { value: string }[];
  templates: readonly { value: string }[];
  tags: readonly { value: string }[];
  choices: Record<string, Option[]>;
}) {
  const t = useTranslations("automation");
  const [sample, setSample] = useState<Record<string, string>>({});
  const [hasOwner, setOwner] = useState(true);
  const [checked, setChecked] = useState("");
  const fields = [...new Set(value.conditions.map((condition) => condition.field))].slice(0, 10);
  const signature = JSON.stringify([value.trigger_event, value.conditions, value.actions, sample, hasOwner]);
  const result =
    checked === signature
      ? previewAutomation({
          trigger: value.trigger_event,
          conditions: value.conditions,
          actions: value.actions,
          sample,
          hasOwner,
          members: new Set(members.map((item) => item.value)),
          templates: new Set(templates.map((item) => item.value)),
          tags: new Set(tags.map((item) => item.value)),
        })
      : null;
  return (
    <Card>
      <CardHeader title={t("preview.title")} description={t("preview.note")} />
      <CardBody className="space-y-3">
        <Checkbox checked={hasOwner} onCheckedChange={(next) => setOwner(next === true)} label={t("preview.owner")} />
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((field) => {
            const shared = { value: sample[field] ?? "", disabled: field === "owner_id" && !hasOwner };
            const change = (next: string) => setSample((old) => ({ ...old, [field]: next }));
            return (
              <FormField key={field} label={t(`fields.${field}` as "fields.priority")}>
                {choices[field]?.length ? (
                  <Select
                    {...shared}
                    placeholder={t("preview.sample")}
                    options={choices[field]}
                    onChange={(event) => change(event.target.value)}
                  />
                ) : (
                  <Input
                    {...shared}
                    maxLength={200}
                    placeholder={t("preview.sample")}
                    onChange={(event) => change(event.target.value)}
                  />
                )}
              </FormField>
            );
          })}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setChecked(signature)}>
          {t("preview.run")}
        </Button>
        {result ? (
          <div
            role="status"
            className={cn(
              "space-y-2 rounded-lg border-s-4 bg-surface-muted px-4 py-3 text-sm",
              !result.valid ? "border-danger" : result.matched ? "border-success" : "border-warning",
            )}
          >
            <p className="font-medium">
              {t(!result.valid ? "preview.invalidRule" : result.matched ? "preview.matched" : "preview.notMatched")}
            </p>
            {result.checks.length ? (
              <ol className="list-decimal ps-6">
                {result.checks.map((check, index) => (
                  <li key={index}>{t(`preview.check_${check}` as "preview.check_match")}</li>
                ))}
              </ol>
            ) : null}
            <ol className="list-decimal ps-6">
              {result.actions.map((action, index) => (
                <li key={index}>
                  {t(`actionTypes.${value.actions[index]?.type}` as "actionTypes.notify")}:{" "}
                  {t(`preview.action_${action}`)}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
