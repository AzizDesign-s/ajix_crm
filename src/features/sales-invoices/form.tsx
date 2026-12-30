"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useFormatLocale } from "@/components/format-locale";
import { UnsavedNavigationGuard } from "@/components/forms/unsaved-navigation-guard";
import { OptimusCreateSection } from "@/components/platform/optimus-create-form";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, Textarea } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, type Option } from "@/components/ui/select";
import { CURRENCIES } from "@/config/site";
import { contactAfterCompany, contactsForCompany, type ContactOption } from "@/features/quotations/contact-choice";
import {
  LineItems,
  linePayload,
  lineTotals,
  newLine,
  type BuilderItem,
  type CatalogueItem,
} from "@/features/quotations/line-items";
import { QuickCustomer } from "@/features/quotations/quick-customer";
import { formatCurrency } from "@/lib/utils";
import { saveSalesInvoiceAction } from "./actions";
import { addDays } from "./model";

export type SalesInvoiceDraft = {
  title: string;
  currency: string;
  company_id: string;
  contact_id: string;
  deal_id: string;
  issue_date: string;
  due_date: string;
  terms: string;
  customer_notes: string;
  payment_details: string;
};

export function SalesInvoiceForm({
  invoiceId,
  initial,
  initialItems,
  catalogue,
  contacts,
  companies,
  deals,
  defaultVat,
  canAddCompany,
  canAddContact,
}: {
  invoiceId?: string;
  initial: SalesInvoiceDraft;
  initialItems: BuilderItem[];
  catalogue: CatalogueItem[];
  contacts: ContactOption[];
  companies: Option[];
  deals: Option[];
  defaultVat: number;
  canAddCompany: boolean;
  canAddContact: boolean;
}) {
  const t = useTranslations("salesInvoices");
  const tq = useTranslations("quotations");
  const tc = useTranslations("common");
  const td = useTranslations("deals");
  const tn = useTranslations("nav");
  const prices = useTranslations("quotationListPrices");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [header, setHeader] = useState(initial);
  const [items, setItems] = useState(initialItems);
  const [companyList, setCompanyList] = useState(companies);
  const [contactList, setContactList] = useState(contacts);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();

  const change = (patch: Partial<SalesInvoiceDraft>) => {
    setDirty(true);
    setHeader((old) => ({ ...old, ...patch }));
  };
  const changeItems = (next: (list: BuilderItem[]) => BuilderItem[]) => {
    setDirty(true);
    setItems(next);
  };
  const chooseCompany = (value: string) =>
    change({ company_id: value, contact_id: contactAfterCompany(contactList, value, header.contact_id) });
  const chooseContact = (value: string) => {
    const own = contactList.find((contact) => contact.value === value)?.company_id;
    const known = own && companyList.some((company) => company.value === own) ? own : "";
    change({ contact_id: value, company_id: header.company_id || known });
  };

  const totals = lineTotals(items);
  const otherCurrency = items.some((item) => item.copiedPriceCurrency && item.copiedPriceCurrency !== header.currency);
  const save = () =>
    start(async () => {
      setErrors({});
      const result = await saveSalesInvoiceAction(invoiceId ?? null, { ...header, items: linePayload(items) });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setDirty(false);
      toast.success(result.message ?? tc("saved"));
      router.push(`/${locale}/app/invoices/${result.data.id}`);
      router.refresh();
    });

  return (
    <div className="min-w-0 space-y-4">
      {dirty ? <UnsavedNavigationGuard pending={pending} /> : null}
      <OptimusCreateSection title={tc("details")} titleId="sales-invoice-details">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label={t("subject")} required error={errors.title} className="sm:col-span-2">
            <Input value={header.title} maxLength={200} onChange={(e) => change({ title: e.target.value })} />
          </FormField>
          <FormField label={tc("currency")}>
            <Select
              value={header.currency}
              onChange={(e) => change({ currency: e.target.value })}
              options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            />
          </FormField>
          <div className="min-w-0">
            <FormField label={tc("company")} hint={t("customerHint")}>
              <SearchableSelect
                label={tc("company")}
                value={header.company_id}
                onChange={chooseCompany}
                options={companyList}
              />
            </FormField>
            {canAddCompany ? (
              <QuickCustomer
                kind="company"
                onSaved={(saved) => {
                  setCompanyList((list) => [saved, ...list]);
                  chooseCompany(saved.value);
                }}
              />
            ) : null}
          </div>
          <div className="min-w-0">
            <FormField label={td("contact")} hint={header.company_id ? tq("contactsOfCompany") : undefined}>
              <SearchableSelect
                label={td("contact")}
                value={header.contact_id}
                onChange={chooseContact}
                options={contactsForCompany(contactList, header.company_id, header.contact_id)}
              />
            </FormField>
            {canAddContact ? (
              <QuickCustomer
                kind="contact"
                company={companyList.find((company) => company.value === header.company_id)}
                onSaved={(saved) => {
                  setContactList((list) => [{ ...saved, company_id: header.company_id || null }, ...list]);
                  change({ contact_id: saved.value });
                }}
              />
            ) : null}
          </div>
          <FormField label={tn("deals")}>
            <SearchableSelect
              label={tn("deals")}
              value={header.deal_id}
              onChange={(value) => change({ deal_id: value })}
              options={deals}
            />
          </FormField>
          <FormField label={t("issueDate")} error={errors.issue_date}>
            <DateInput
              value={header.issue_date}
              onChange={(e) => {
                // The time to pay stays the same when the invoice date moves.
                const next = e.target.value;
                const days = Math.round((Date.parse(header.due_date) - Date.parse(header.issue_date)) / 86_400_000);
                change({ issue_date: next, ...(next && days >= 0 ? { due_date: addDays(next, days) } : {}) });
              }}
            />
          </FormField>
          <FormField label={t("dueDate")} error={errors.due_date}>
            <DateInput
              value={header.due_date}
              min={header.issue_date || undefined}
              onChange={(e) => change({ due_date: e.target.value })}
            />
          </FormField>
        </div>
      </OptimusCreateSection>
      <LineItems
        items={items}
        catalogue={catalogue}
        currency={header.currency}
        errors={errors}
        onAdd={(item) => changeItems((list) => [...list, newLine(item, defaultVat)])}
        onUpdate={(key, patch) =>
          changeItems((list) => list.map((item) => (item.key === key ? { ...item, ...patch } : item)))
        }
        onRemove={(key) => changeItems((list) => list.filter((item) => item.key !== key))}
      />
      <Card>
        <CardBody className="grid gap-4 lg:grid-cols-3">
          <FormField label={t("paymentDetails")} hint={t("paymentDetailsHint")}>
            <Textarea
              rows={5}
              maxLength={2000}
              value={header.payment_details}
              onChange={(e) => change({ payment_details: e.target.value })}
            />
          </FormField>
          <FormField label={tq("customerNotes")}>
            <Textarea
              rows={5}
              maxLength={5000}
              value={header.customer_notes}
              onChange={(e) => change({ customer_notes: e.target.value })}
            />
          </FormField>
          <FormField label={tq("terms")}>
            <Textarea
              rows={5}
              maxLength={10000}
              value={header.terms}
              onChange={(e) => change({ terms: e.target.value })}
            />
          </FormField>
        </CardBody>
      </Card>
      <div className="action-dock flex flex-wrap items-center gap-2 px-4 py-2.5">
        {otherCurrency ? (
          <Alert tone="warning" className="w-full">
            {prices("currencyMismatch")}
          </Alert>
        ) : null}
        {totals ? (
          <p className="me-auto flex items-baseline gap-2 text-sm text-muted" aria-live="polite">
            {tq("grandTotal")}
            <strong className="text-lg font-semibold text-foreground tabular-nums">
              {formatCurrency(totals.total, header.currency, formatLocale)}
            </strong>
          </p>
        ) : null}
        <Button onClick={save} loading={pending} disabled={!items.length || otherCurrency}>
          {tq("saveDraft")}
        </Button>
      </div>
    </div>
  );
}
