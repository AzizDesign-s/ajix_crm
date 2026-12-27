"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { saveLeadReason } from "./qualification-config-action";
import type { LeadReasonRow } from "./qualification-model";

export function LeadReasonConfig({ org, rows, canManage }: { org: string; rows: LeadReasonRow[]; canManage: boolean }) {
  const t = useTranslations("qualification"),
    tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title={t("settingsTitle")} description={t("settingsDescription")} />
      <CardBody className="space-y-3">
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.reason_key} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>
                <bdi>{r.label_en}</bdi>
                {" · "}
                <bdi dir="rtl">{r.label_ar}</bdi>
              </span>
              <span className="flex items-center gap-2">
                <span className="text-xs text-muted">
                  {r.custom ? (r.active ? tc("active") : tc("inactive")) : t("builtIn")}
                </span>
                {r.custom && canManage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => void run(() => saveLeadReason(org, r.reason_key, !r.active))}
                  >
                    {r.active ? tc("disable") : tc("enable")}
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        {canManage ? (
          <form
            className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              void run(
                () => saveLeadReason(org, null, true, String(data.get("en") ?? ""), String(data.get("ar") ?? "")),
                { onSuccess: () => form.reset() },
              );
            }}
          >
            <FormField label={t("english")} required>
              <Input name="en" maxLength={100} required />
            </FormField>
            <FormField label={t("arabic")} required>
              <Input name="ar" dir="rtl" maxLength={100} required />
            </FormField>
            <Button type="submit" loading={pending}>
              {tc("add")}
            </Button>
          </form>
        ) : null}
      </CardBody>
    </Card>
  );
}
