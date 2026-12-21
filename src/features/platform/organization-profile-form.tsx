"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { OptimusCreateSection } from "@/components/platform/optimus-create-form";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import { updateOrganizationContact } from "./organization-admin-actions";
import { organizationAdminCopy } from "./organization-admin-copy";
import { organizationContactSchema } from "./organization-admin-model";

type ContactKey =
  "name" | "industry" | "contact_name" | "contact_email" | "contact_phone" | "website" | "city" | "address";

export function OrganizationProfileForm({ id, initial }: { id: string; initial: Record<ContactKey, string | null> }) {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const locale = useLocale();
  const copy = organizationAdminCopy(locale);
  const router = useRouter();
  const { run, pending } = useAction();
  const [errors, setErrors] = useState<Partial<Record<ContactKey, string>>>({});
  const path = "/admin/organizations/" + id;
  const labels: Record<ContactKey, string> = {
    name: tc("name"),
    industry: t("orgWizard.industry"),
    contact_name: t("orgWizard.contactPerson"),
    contact_email: tc("email"),
    contact_phone: tc("phone"),
    website: copy.website,
    city: tc("city"),
    address: copy.address,
  };
  const fieldTypes: Partial<Record<ContactKey, string>> = { contact_email: "email", contact_phone: "tel" };
  const maxLengths: Record<ContactKey, number> = {
    name: 160,
    industry: 120,
    contact_name: 120,
    contact_email: 254,
    contact_phone: 20,
    website: 300,
    city: 100,
    address: 500,
  };
  return (
    <div className="max-w-4xl">
      <OptimusCreateSection
        title={locale === "ar" ? "بيانات المؤسسة وجهة الاتصال" : "Organization and contact details"}
        description={copy.editHelp}
      >
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            const form = new FormData(event.currentTarget);
            const data = Object.fromEntries(Object.keys(labels).map((key) => [key, String(form.get(key) ?? "")]));
            const parsed = organizationContactSchema.safeParse(data);
            if (!parsed.success) {
              const next: Partial<Record<ContactKey, string>> = {};
              for (const issue of parsed.error.issues) {
                const key = issue.path[0];
                if (typeof key === "string" && key in labels)
                  next[key as ContactKey] = key === "name" && !(data.name ?? "").trim() ? copy.required : copy.invalid;
              }
              setErrors(next);
              return;
            }
            setErrors({});
            void run(() => updateOrganizationContact(id, data), { onSuccess: () => router.push(path) });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {(Object.keys(labels) as ContactKey[]).map((key) => (
              <FormField
                key={key}
                label={labels[key]}
                required={key === "name"}
                error={errors[key]}
                className={key === "address" ? "sm:col-span-2" : ""}
              >
                {key === "address" ? (
                  <Textarea
                    name={key}
                    rows={3}
                    maxLength={maxLengths[key]}
                    defaultValue={initial[key] ?? ""}
                    disabled={pending}
                  />
                ) : (
                  <Input
                    name={key}
                    type={fieldTypes[key] ?? "text"}
                    maxLength={maxLengths[key]}
                    defaultValue={initial[key] ?? ""}
                    disabled={pending}
                  />
                )}
              </FormField>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Link href={path} className={buttonClass("outline")}>
              {tc("cancel")}
            </Link>
            <Button type="submit" loading={pending}>
              {tc("save")}
            </Button>
          </div>
        </form>
      </OptimusCreateSection>
    </div>
  );
}
