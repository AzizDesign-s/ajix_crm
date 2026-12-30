"use client";

import { Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { saveSalesInvoiceSettingsAction } from "./actions";
import type { SalesInvoiceSettings } from "./model";

export function SalesInvoiceSettingsDialog({ value }: { value: SalesInvoiceSettings }) {
  const t = useTranslations("salesInvoices");
  const tc = useTranslations("common");
  const tq = useTranslations("quotations");
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title={t("settings")}
      description={t("settingsBody")}
      trigger={
        <Button variant="outline">
          <Settings2 aria-hidden />
          {t("settings")}
        </Button>
      }
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="sales-invoice-settings" loading={pending}>
            {tc("save")}
          </Button>
        </>
      }
    >
      <form
        id="sales-invoice-settings"
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const input = Object.fromEntries(new FormData(event.currentTarget));
          void run(() => saveSalesInvoiceSettingsAction(input), { onSuccess: () => setOpen(false) });
        }}
      >
        <FormField label={t("prefix")} hint={t("prefixHint")} required>
          <Input name="prefix" required maxLength={10} defaultValue={value.prefix} dir="ltr" />
        </FormField>
        <FormField label={t("dueDays")} hint={t("dueDaysHint")} required>
          <Input name="due_days" type="number" min={0} max={365} required defaultValue={value.due_days} />
        </FormField>
        <FormField label={t("paymentDetails")} hint={t("paymentDetailsHint")} className="sm:col-span-2">
          <Textarea name="payment_details" rows={4} maxLength={2000} defaultValue={value.payment_details} />
        </FormField>
        <FormField label={tq("terms")} className="sm:col-span-2">
          <Textarea name="terms" rows={4} maxLength={10000} defaultValue={value.terms} />
        </FormField>
      </form>
    </Modal>
  );
}
