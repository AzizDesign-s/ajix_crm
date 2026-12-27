"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { AutomationValue } from "./builder";
import { previewAutomation } from "./workflow-preview-model";

export function WorkflowPreview({
  value,
  members,
  templates,
  tags,
}: {
  value: AutomationValue;
  members: readonly { value: string }[];
  templates: readonly { value: string }[];
  tags: readonly { value: string }[];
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={hasOwner} onChange={(event) => setOwner(event.target.checked)} />
          {t("preview.owner")}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((field) => (
            <label key={field} className="grid gap-1 text-sm">
              {t(`fields.${field}` as "fields.priority")}
              <Input
                value={sample[field] ?? ""}
                maxLength={200}
                disabled={field === "owner_id" && !hasOwner}
                placeholder={t("preview.sample")}
                onChange={(event) => {
                  const next = event.target.value;
                  setSample((old) => ({ ...old, [field]: next }));
                }}
              />
            </label>
          ))}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setChecked(signature)}>
          {t("preview.run")}
        </Button>
        {result ? (
          <div role="status" className="space-y-2 text-sm">
            <p>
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
