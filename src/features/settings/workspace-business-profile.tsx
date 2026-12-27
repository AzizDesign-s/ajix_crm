"use client";

import { useState, useTransition } from "react";
import type { z } from "zod";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { fieldClass } from "@/components/ui/field-class";
import { Input, Textarea } from "@/components/ui/input";
import type { businessProfileSnapshot } from "./workspace-business-profile-model";
import { saveWorkspaceBusinessProfile } from "./workspace-business-profile-action";

const simple = [
  ["legal_name", 160],
  ["business_type", 100],
  ["trade_license_number", 80],
  ["trade_license_authority", 160],
  ["country", 100],
  ["emirate_region", 100],
] as const;
const sizes = ["1-10", "11-50", "51-200", "201-500", "501+"] as const;
export function WorkspaceBusinessProfile({
  data,
  writable,
}: {
  data: z.infer<typeof businessProfileSnapshot> | null;
  writable: boolean;
}) {
  const t = useTranslations("workspaceBusinessProfile");
  const common = useTranslations("common");
  const [status, setStatus] = useState("");
  const [pending, submit] = useTransition();
  const value = (key: keyof NonNullable<typeof data>["details"]) => data?.details[key] ?? "";
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        {!data ? (
          <p role="status" className="text-sm text-muted">
            {t("unavailable")}
          </p>
        ) : (
          <form
            key={data.revision}
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!writable || pending) return;
              const form = new FormData(event.currentTarget);
              setStatus("");
              submit(async () => {
                try {
                  setStatus(await saveWorkspaceBusinessProfile(form));
                } catch {
                  setStatus("failed");
                }
              });
            }}
          >
            <input type="hidden" name="revision" value={data.revision} />
            <fieldset disabled={!writable || pending} className="grid min-w-0 gap-4 sm:grid-cols-2">
              {simple.map(([key, max]) => (
                <FormField key={key} label={t(key)}>
                  <Input name={key} maxLength={max} defaultValue={value(key)} />
                </FormField>
              ))}
              <FormField label={t("trade_license_expiry")} hint={t("expiryHint")}>
                <Input
                  name="trade_license_expiry"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-31"
                  defaultValue={value("trade_license_expiry")}
                />
              </FormField>
              <FormField label={t("company_size")}>
                <select name="company_size" defaultValue={value("company_size")} className={fieldClass + " h-9"}>
                  <option value="">{t("notSpecified")}</option>
                  {sizes.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={t("billing_address")} className="sm:col-span-2">
                <Textarea name="billing_address" maxLength={300} defaultValue={value("billing_address")} />
              </FormField>
            </fieldset>
            {writable ? (
              <Button type="submit" loading={pending}>
                {common("saveChanges")}
              </Button>
            ) : null}
            {status === "saved" ? (
              <p role="status" className="text-sm">
                {t("saved")}
              </p>
            ) : null}
            {status === "invalid" || status === "failed" || status === "conflict" ? (
              <p role="alert" className="text-sm text-danger">
                {t(status)}
              </p>
            ) : null}
          </form>
        )}
      </CardBody>
    </Card>
  );
}
