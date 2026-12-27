"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { writeTermsTemplate } from "./terms-template-action";
import { type QuoteTermsTemplate } from "./terms-template-model";
export function QuoteTermsTemplateSettings({
  templates,
  writable,
}: {
  templates: QuoteTermsTemplate[];
  writable: boolean;
}) {
  const t = useTranslations("quotationTermsTemplates");
  return (
    <Card>
      <CardHeader title={t("title")} description={t("help")} />
      <CardBody className="space-y-4">
        {templates.map((row) => (
          <TemplateForm key={row.id} row={row} writable={writable} />
        ))}
        {writable && templates.length < 10 ? <TemplateForm writable={writable} /> : null}
      </CardBody>
    </Card>
  );
}
function TemplateForm({ row, writable }: { row?: QuoteTermsTemplate; writable: boolean }) {
  const t = useTranslations("quotationTermsTemplates");
  const c = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <form
      className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        void run(
          () =>
            writeTermsTemplate({
              action: "save",
              id: row?.id ?? null,
              name: f.get("name"),
              nameAr: f.get("nameAr"),
              terms: f.get("terms"),
              validity: Number(f.get("validity")),
            }),
          {
            onSuccess: () => {
              if (!row) form.reset();
            },
          },
        );
      }}
    >
      <FormField label={t("nameEn")} required>
        <Input name="name" defaultValue={row?.name} maxLength={80} required disabled={!writable} />
      </FormField>
      <FormField label={t("nameAr")} required>
        <Input dir="rtl" name="nameAr" defaultValue={row?.name_ar} maxLength={80} required disabled={!writable} />
      </FormField>
      <FormField label={t("days")} required>
        <Input
          name="validity"
          defaultValue={row?.validity_days ?? 30}
          type="number"
          min={1}
          max={365}
          required
          disabled={!writable}
        />
      </FormField>
      <FormField label={t("terms")} className="sm:col-span-3">
        <Textarea name="terms" rows={3} maxLength={5000} defaultValue={row?.terms ?? ""} disabled={!writable} />
      </FormField>
      {writable ? (
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <Button type="submit" size="sm" loading={pending}>
            {row ? c("save") : t("add")}
          </Button>
          {row ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => {
                if (window.confirm(t("removeConfirm")))
                  void run(() => writeTermsTemplate({ action: "delete", id: row.id }));
              }}
            >
              {c("remove")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
