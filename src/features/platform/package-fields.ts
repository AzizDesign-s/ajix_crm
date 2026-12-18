import type { FormSection } from "@/components/forms/record-form";
import { commercialCopy } from "./commercial-copy";

export function packageFields(
  locale: string,
  labels: { name: string; description: string; active: string },
  isNew: boolean,
): FormSection[] {
  const c = commercialCopy(locale);
  return [
    {
      title: isNew ? c.detailsStep : c.settings,
      fields: [
        { name: "name", label: labels.name, required: true },
        { name: "key", label: c.packageKey, required: true, hint: c.keyHelp, type: isNew ? undefined : "hidden" },
        {
          name: "tier",
          label: c.tier,
          type: "select",
          required: true,
          options: ["starter", "professional", "enterprise", "custom"].map((x) => ({ value: x, label: x })),
        },
        { name: "description", label: labels.description, type: "textarea", span: 2 },
        { name: "is_available", label: labels.active, type: "checkbox", span: 2 },
      ],
    },
  ];
}
