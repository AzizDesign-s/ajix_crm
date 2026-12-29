"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { saveBillingContact } from "./billing-contact-action";
import type { BillingContact } from "./billing-contact-model";

const fields = [
  { name: "name", type: "text", max: 120, required: true },
  { name: "email", type: "email", max: 254, required: true },
  { name: "phone", type: "tel", max: 40, required: false },
  { name: "city", type: "text", max: 120, required: false },
  { name: "address", type: "text", max: 500, required: false },
] as const;

export function BillingContactForm({ org, contact }: { org: string; contact: BillingContact | null }) {
  const t = useTranslations("billingContact");
  const tc = useTranslations("common");
  const [value, setValue] = useState({
    name: contact?.name ?? "",
    email: contact?.email ?? "",
    phone: contact?.phone ?? "",
    address: contact?.address ?? "",
    city: contact?.city ?? "",
  });
  const { run, pending } = useAction();
  return (
    <form
      className="grid gap-3 @md:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => saveBillingContact({ org, contact: value }));
      }}
    >
      {fields.map((field) => (
        <FormField
          key={field.name}
          label={tc(field.name)}
          required={field.required}
          className={field.name === "address" ? "@md:col-span-2" : undefined}
        >
          <Input
            type={field.type}
            maxLength={field.max}
            required={field.required}
            value={value[field.name]}
            onChange={(event) => setValue({ ...value, [field.name]: event.target.value })}
          />
        </FormField>
      ))}
      <div className="flex flex-wrap gap-2 @md:col-span-2">
        <Button type="submit" size="sm" loading={pending}>
          {tc("save")}
        </Button>
        {contact ? (
          <ConfirmDialog
            title={t("removeTitle")}
            body={t("removeBody")}
            confirmLabel={t("remove")}
            cancelLabel={tc("cancel")}
            trigger={
              <Button type="button" size="sm" variant="outline" disabled={pending}>
                {t("remove")}
              </Button>
            }
            onConfirm={() => run(() => saveBillingContact({ org, contact: null }))}
          />
        ) : null}
      </div>
    </form>
  );
}
