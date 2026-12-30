"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { saveCompany, saveContact } from "@/features/contacts/actions";
import { useAction } from "@/hooks/use-action";
import type { ActionResult } from "@/lib/errors";

type Saved = { value: string; label: string };

/** Adds a missing company or contact without leaving the quotation. Normal saving rules and permissions apply. */
export function QuickCustomer({
  kind,
  company,
  onSaved,
}: {
  kind: "company" | "contact";
  company?: { value: string; label: string };
  onSaved: (saved: Saved) => void;
}) {
  const t = useTranslations("quickCustomer");
  const tc = useTranslations("common");
  const form = useId();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { run, pending } = useAction();
  const change = (next: boolean) => {
    setOpen(next);
    setErrors({});
  };
  const label = t(kind === "company" ? "newCompany" : "newContact");
  return (
    <Modal
      open={open}
      onOpenChange={change}
      size="sm"
      title={label}
      description={kind === "contact" && company ? t("contactOf", { company: company.label }) : undefined}
      trigger={
        <Button size="sm" variant="ghost" className="mt-1">
          <Plus />
          {label}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => change(false)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form={form} loading={pending}>
            {tc("save")}
          </Button>
        </>
      }
    >
      <form
        id={form}
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          // The dialog is drawn inside the quotation page, so its form must not reach the page's own.
          event.stopPropagation();
          const f = new FormData(event.currentTarget);
          const text = (key: string) => String(f.get(key) ?? "").trim();
          const name = kind === "company" ? text("name") : [text("first_name"), text("last_name")].join(" ").trim();
          void run(
            async () => {
              const values = Object.fromEntries([...f.entries()].filter(([, value]) => value !== ""));
              const result = (await (kind === "company"
                ? saveCompany(values)
                : saveContact({ ...values, company_id: company?.value ?? null }))) as ActionResult<{ id: string }>;
              setErrors(result.ok ? {} : (result.fieldErrors ?? {}));
              return result;
            },
            {
              // Refreshing would rebuild the page under a half-written quotation.
              refresh: false,
              onSuccess: (saved) => {
                onSaved({ value: saved.id, label: name });
                change(false);
              },
            },
          );
        }}
      >
        {kind === "company" ? (
          <FormField label={tc("name")} required error={errors.name}>
            <Input name="name" maxLength={200} />
          </FormField>
        ) : (
          <>
            <FormField label={t("firstName")} required error={errors.first_name}>
              <Input name="first_name" maxLength={100} />
            </FormField>
            <FormField label={t("lastName")} error={errors.last_name}>
              <Input name="last_name" maxLength={100} />
            </FormField>
          </>
        )}
        <FormField label={tc("email")} error={errors.email}>
          <Input name="email" type="email" dir="ltr" />
        </FormField>
        <FormField label={tc("phone")} error={errors.phone}>
          <Input name="phone" type="tel" dir="ltr" />
        </FormField>
      </form>
    </Modal>
  );
}
