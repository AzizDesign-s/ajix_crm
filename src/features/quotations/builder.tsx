"use client";

import { useFormatLocale } from "@/components/format-locale";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { UnsavedNavigationGuard } from "@/components/forms/unsaved-navigation-guard";
import { OptimusCreateSection } from "@/components/platform/optimus-create-form";
import { editableQuotationInternalNote, type QuotationNoteAccess } from "./internal-note-model";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, Textarea } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, type Option } from "@/components/ui/select";
import { contactAfterCompany, contactsForCompany, type ContactOption } from "./contact-choice";
import { QuickCustomer } from "./quick-customer";
import { CURRENCIES, TAX_CATEGORIES } from "@/config/site";
import { computeDocument, computeLine, type TaxCategory } from "@/lib/money";
import { formatCurrency } from "@/lib/utils";
import { createQuotationAction, saveQuotationDraftAction, submitQuotationAction } from "./actions";

import { QuoteListPrice } from "./list-price-picker";
import { canApplyVerifiedListPrice } from "./list-price-model";

import { applyTemplateTerms, type QuoteTermsTemplate } from "./terms-template-model";

export type BuilderItem = {
  copiedPriceCurrency?: string;
  key: string;
  product_id: string | null;
  item_type: "product" | "service" | "custom";
  name: string;
  description: string;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_percent: string;
  tax_rate: string;
  tax_category: TaxCategory;
  max_discount?: number | null;
};

export type CatalogueItem = {
  id: string;
  name: string;
  item_type: "product" | "service";
  unit_price: number;
  currency: string;
  tax_rate: number;
  tax_category: TaxCategory;
  unit: string;
  description: string | null;
  max_discount_percent: number | null;
};

let counter = 0;
const newKey = () => `l${Date.now()}${counter++}`;

export function QuotationBuilder({
  quotationId,
  priceListsAvailable,
  termsTemplates,
  internalNotesAccess,
  titleReadOnly = false,
  initial,
  catalogue,
  contacts,
  companies,
  deals,
  canAddCompany = false,
  canAddContact = false,
  defaultVat,
  approvalRequired,
}: {
  quotationId?: string;
  priceListsAvailable?: boolean;
  termsTemplates?: QuoteTermsTemplate[];
  internalNotesAccess: QuotationNoteAccess;
  titleReadOnly?: boolean;
  initial: {
    title: string;
    currency: string;
    contact_id: string;
    company_id: string;
    deal_id: string;
    issue_date: string;
    valid_until: string;
    terms: string;
    customer_notes: string;
    internal_notes: string;
    items: BuilderItem[];
  };
  catalogue: CatalogueItem[];
  contacts: ContactOption[];
  canAddCompany?: boolean;
  canAddContact?: boolean;
  companies: Option[];
  deals: Option[];
  defaultVat: number;
  approvalRequired: boolean;
}) {
  const t = useTranslations("quotations");
  const tc = useTranslations("common");
  const discountApproval = useTranslations("quotationDiscountApproval");
  const tList = useTranslations("quotationListPrices");
  const tp = useTranslations("products");
  const td = useTranslations("deals");
  const tn = useTranslations("nav");
  const locale = useLocale();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [header, setHeader] = useState({ ...initial, items: undefined });
  const currencyRef = useRef(initial.currency);
  const [items, setItems] = useState<BuilderItem[]>(initial.items);
  const [chosenTemplate, setChosenTemplate] = useState("");
  const templatesCopy = useTranslations("quotationTermsTemplates");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const [dirty, setDirty] = useState(false);

  const totals = useMemo(() => {
    try {
      return computeDocument(
        items.map((i) => ({
          quantity: i.quantity || "0",
          unitPrice: i.unit_price || "0",
          discountPercent: i.discount_percent || "0",
          taxRate: i.tax_rate || "0",
          taxCategory: i.tax_category,
        })),
      );
    } catch {
      return null;
    }
  }, [items]);

  const update = (key: string, patch: Partial<BuilderItem>) => {
    setDirty(true);
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  };
  const add = (item?: CatalogueItem) => {
    setDirty(true);
    setItems((list) => [
      ...list,
      item
        ? {
            key: newKey(),
            product_id: item.id,
            item_type: item.item_type,
            name: item.name,
            description: item.description ?? "",
            quantity: "1",
            unit: item.unit,
            unit_price: String(item.unit_price),
            // A price in another currency has to be entered by hand; the number is never relabelled.
            copiedPriceCurrency: item.currency,
            discount_percent: "0",
            tax_rate: String(item.tax_rate),
            tax_category: item.tax_category,
            max_discount: item.max_discount_percent,
          }
        : {
            key: newKey(),
            product_id: null,
            item_type: "custom",
            name: "",
            description: "",
            quantity: "1",
            unit: "unit",
            unit_price: "0",
            discount_percent: "0",
            tax_rate: String(defaultVat),
            tax_category: "standard",
          },
    ]);
  };
  const setH = (k: string, v: string) => {
    if (k === "currency") currencyRef.current = v;
    setDirty(true);
    setHeader((h) => ({ ...h, [k]: v }));
  };

  const [companyList, setCompanyList] = useState(companies);
  const [contactList, setContactList] = useState(contacts);
  const chooseCompany = (value: string) => {
    setDirty(true);
    setHeader((h) => ({
      ...h,
      company_id: value,
      contact_id: contactAfterCompany(contactList, value, h.contact_id),
    }));
  };
  const chooseContact = (value: string) => {
    setDirty(true);
    const own = contactList.find((contact) => contact.value === value)?.company_id;
    // The contact already says which company this is for.
    const known = own && companyList.some((company) => company.value === own) ? own : null;
    setHeader((h) => ({ ...h, contact_id: value, company_id: h.company_id || (known ?? "") }));
  };

  const payload = () => ({
    title: header.title,
    currency: header.currency,
    contact_id: header.contact_id || null,
    company_id: header.company_id || null,
    deal_id: header.deal_id || null,
    issue_date: header.issue_date || null,
    valid_until: header.valid_until || null,
    terms: header.terms,
    customer_notes: header.customer_notes,
    ...editableQuotationInternalNote(internalNotesAccess, header.internal_notes),
    items: items.map((i) => ({
      product_id: i.product_id,
      item_type: i.item_type,
      name: i.name,
      description: i.description,
      quantity: i.quantity,
      unit: i.unit,
      unit_price: i.unit_price,
      discount_percent: i.discount_percent || "0",
      tax_rate: i.tax_category === "standard" ? i.tax_rate || "0" : "0",
      tax_category: i.tax_category,
    })),
  });

  const mismatchedPrice = items.some(
    (item) => item.copiedPriceCurrency && item.copiedPriceCurrency !== header.currency,
  );
  const save = (submit: boolean) =>
    start(async () => {
      if (mismatchedPrice) return;
      setErrors({});
      const result = quotationId
        ? await saveQuotationDraftAction(quotationId, payload())
        : await createQuotationAction(payload());
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      const qid = result.data.id;
      setDirty(false);
      if (submit) {
        const s = await submitQuotationAction(qid);
        if (!s.ok) toast.error(s.error);
        else toast.success(t(`internal.${s.data}` as "internal.approved"));
      } else toast.success(result.message ?? tc("saved"));
      router.push(`/${locale}/app/quotations/${qid}`);
      router.refresh();
    });

  const money = (v: string | number) => formatCurrency(v, header.currency, formatLocale);

  return (
    <div className="min-w-0 space-y-4">
      {dirty ? <UnsavedNavigationGuard pending={pending} /> : null}
      <OptimusCreateSection title={tc("details")} titleId="quotation-builder-details">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label={t("quoteTitle")} required error={errors.title} className="sm:col-span-2">
            <Input value={header.title} readOnly={titleReadOnly} onChange={(e) => setH("title", e.target.value)} />
          </FormField>
          <FormField label={tc("currency")}>
            <Select
              value={header.currency}
              onChange={(e) => setH("currency", e.target.value)}
              options={CURRENCIES.map((c) => ({ value: c, label: c }))}
            />
          </FormField>
          <div className="min-w-0">
            <FormField label={tc("company")}>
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
            <FormField label={td("contact")} hint={header.company_id ? t("contactsOfCompany") : undefined}>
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
                  setH("contact_id", saved.value);
                }}
              />
            ) : null}
          </div>
          <FormField label={tn("deals")}>
            <SearchableSelect
              label={tn("deals")}
              value={header.deal_id}
              onChange={(value) => setH("deal_id", value)}
              options={deals}
            />
          </FormField>
          <FormField label={t("issueDate")} error={errors.issue_date}>
            <DateInput value={header.issue_date} onChange={(e) => setH("issue_date", e.target.value)} />
          </FormField>
          <FormField label={t("validUntil")} error={errors.valid_until}>
            <DateInput value={header.valid_until} onChange={(e) => setH("valid_until", e.target.value)} />
          </FormField>
        </div>
      </OptimusCreateSection>

      <Card className="min-w-0">
        <CardHeader
          title={t("lineItems")}
          description={t("vatNote")}
          actions={
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="w-56 max-w-full">
                <SearchableSelect
                  label={t("addFromCatalogue")}
                  aria-label={t("addFromCatalogue")}
                  value=""
                  clearable={false}
                  placeholder={t("addFromCatalogue")}
                  options={catalogue.map((c) => ({
                    value: c.id,
                    label: `${c.name} · ${formatCurrency(c.unit_price, c.currency, formatLocale)}`,
                  }))}
                  onChange={(value) => {
                    const item = catalogue.find((c) => c.id === value);
                    if (item) add(item);
                  }}
                />
              </div>
              <Button size="sm" variant="outline" onClick={() => add()}>
                <Plus />
                {t("addItem")}
              </Button>
            </div>
          }
        />
        {errors.items ? (
          <Alert tone="danger" className="m-4">
            {errors.items}
          </Alert>
        ) : null}
        <div role="region" aria-label={t("lineItems")} tabIndex={0} className="@container overflow-x-auto">
          <table className="line-editor w-full text-sm">
            <thead className="bg-surface-muted text-13 text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-start font-medium">
                  {t("item")}
                </th>
                <th scope="col" className="w-24 px-2 py-2 text-end font-medium">
                  {t("quantity")}
                </th>
                <th scope="col" className="w-32 px-2 py-2 text-end font-medium">
                  {t("unitPrice")}
                </th>
                <th scope="col" className="w-20 px-2 py-2 text-end font-medium">
                  {t("discount")}
                </th>
                <th scope="col" className="w-44 px-2 py-2 text-start font-medium">
                  {tp("taxCategory")}
                </th>
                <th scope="col" className="w-32 px-3 py-2 text-end font-medium">
                  {t("lineTotal")}
                </th>
                <th scope="col" className="relative w-10">
                  <span className="sr-only">{tc("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-muted">
                    {t("noItems")}
                  </td>
                </tr>
              ) : null}
              {items.map((item, index) => {
                let line: ReturnType<typeof computeLine> | null = null;
                try {
                  line = computeLine({
                    quantity: item.quantity || "0",
                    unitPrice: item.unit_price || "0",
                    discountPercent: item.discount_percent || "0",
                    taxRate: item.tax_rate || "0",
                    taxCategory: item.tax_category,
                  });
                } catch {
                  line = null;
                }
                const discountTooHigh = item.max_discount != null && Number(item.discount_percent) > item.max_discount;
                const err = (f: string) => errors[`items.${index}.${f}`];
                return (
                  <tr key={item.key} className="align-top">
                    <td data-cell="item" className="px-3 py-2">
                      <Input
                        aria-label={`${t("item")} ${index + 1}`}
                        placeholder={t("item")}
                        value={item.name}
                        onChange={(e) => update(item.key, { name: e.target.value })}
                        aria-invalid={Boolean(err("name")) || undefined}
                      />
                      <Textarea
                        rows={1}
                        className="mt-1.5 min-h-8 py-1.5 text-13"
                        placeholder={tc("description")}
                        value={item.description}
                        onChange={(e) => update(item.key, { description: e.target.value })}
                        aria-label={`${tc("description")} ${index + 1}`}
                      />
                    </td>
                    <td data-label={t("quantity")} className="px-2 py-2">
                      <Input
                        type="number"
                        min="0.001"
                        step="any"
                        className="tabular text-end"
                        value={item.quantity}
                        onChange={(e) => update(item.key, { quantity: e.target.value })}
                        aria-label={`${t("quantity")} ${index + 1}`}
                        aria-invalid={Boolean(err("quantity")) || undefined}
                      />
                      <Input
                        className="mt-1.5 h-8 text-end text-13"
                        value={item.unit}
                        onChange={(e) => update(item.key, { unit: e.target.value })}
                        aria-label={`${tp("unit")} ${index + 1}`}
                      />
                    </td>
                    <td data-label={t("unitPrice")} className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        className="tabular text-end"
                        value={item.unit_price}
                        onChange={(e) =>
                          update(item.key, { unit_price: e.target.value, copiedPriceCurrency: undefined })
                        }
                        aria-label={`${t("unitPrice")} ${index + 1}`}
                      />
                      {priceListsAvailable && item.product_id ? (
                        <QuoteListPrice
                          key={
                            header.currency +
                            ":" +
                            item.product_id +
                            ":" +
                            item.unit_price +
                            ":" +
                            (item.copiedPriceCurrency ?? "")
                          }
                          quote={quotationId}
                          product={item.product_id}
                          currency={header.currency}
                          onApply={(amount) => {
                            const currentCurrency = currencyRef.current;
                            if (currentCurrency !== header.currency) return;
                            setDirty(true);
                            setItems((list) =>
                              list.map((line) =>
                                canApplyVerifiedListPrice(line, item, currentCurrency, header.currency)
                                  ? { ...line, unit_price: amount, copiedPriceCurrency: header.currency }
                                  : line,
                              ),
                            );
                          }}
                        />
                      ) : null}
                    </td>
                    <td data-label={t("discount")} className="px-2 py-2">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        className="tabular text-end"
                        value={item.discount_percent}
                        onChange={(e) => update(item.key, { discount_percent: e.target.value })}
                        aria-label={`${t("discount")} ${index + 1}`}
                        aria-invalid={discountTooHigh || undefined}
                      />
                      {discountTooHigh ? <p className="mt-1 text-xs text-danger">≤ {item.max_discount}%</p> : null}
                    </td>
                    <td data-label={tp("taxCategory")} className="px-2 py-2">
                      <Select
                        value={item.tax_category}
                        onChange={(e) => update(item.key, { tax_category: e.target.value as TaxCategory })}
                        options={TAX_CATEGORIES.map((c) => ({ value: c, label: tp(`tax.${c}`) }))}
                        aria-label={`${tp("taxCategory")} ${index + 1}`}
                      />
                      {item.tax_category === "standard" ? (
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          className="mt-1.5 h-8 text-end text-13"
                          value={item.tax_rate}
                          onChange={(e) => update(item.key, { tax_rate: e.target.value })}
                          aria-label={`${t("tax")} ${index + 1}`}
                        />
                      ) : null}
                    </td>
                    <td
                      data-cell="total"
                      data-label={t("lineTotal")}
                      className="tabular px-3 py-2 text-end font-medium"
                    >
                      {line ? money(line.total) : "—"}
                      {line && Number(line.tax) ? (
                        <p className="text-xs font-normal text-muted">+ {money(line.tax)}</p>
                      ) : null}
                    </td>
                    <td data-cell="remove" className="py-2 pe-2">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`${tc("remove")} ${index + 1}`}
                        onClick={() => {
                          setDirty(true);
                          setItems((l) => l.filter((i) => i.key !== item.key));
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {totals ? (
          <dl className="ms-auto w-full max-w-xs space-y-1.5 border-t border-border p-5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">{t("subtotal")}</dt>
              <dd className="tabular">{money(totals.subtotal)}</dd>
            </div>
            {Number(totals.discount) ? (
              <div className="flex justify-between">
                <dt className="text-muted">{t("discountTotal")}</dt>
                <dd className="tabular">− {money(totals.discount)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-muted">{t("taxTotal")}</dt>
              <dd className="tabular">{money(totals.tax)}</dd>
            </div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>{t("grandTotal")}</dt>
              <dd className="tabular">{money(totals.total)}</dd>
            </div>
          </dl>
        ) : null}
      </Card>

      <Card>
        <CardBody className="grid gap-4 lg:grid-cols-3">
          <FormField label={t("customerNotes")}>
            <Textarea rows={5} value={header.customer_notes} onChange={(e) => setH("customer_notes", e.target.value)} />
          </FormField>
          <div className="space-y-2">
            {!quotationId && termsTemplates?.length ? (
              <div className="mb-2 space-y-2">
                <Select
                  value={chosenTemplate}
                  aria-label={templatesCopy("choose")}
                  placeholder={templatesCopy("choose")}
                  options={termsTemplates.map((row) => ({
                    value: row.id,
                    label: locale === "ar" ? row.name_ar : row.name,
                  }))}
                  onChange={(e) => setChosenTemplate(e.target.value)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!chosenTemplate}
                  onClick={() => {
                    const template = termsTemplates.find((row) => row.id === chosenTemplate);
                    if (!template) return;
                    const next = applyTemplateTerms(header.issue_date, template);
                    if (!next) {
                      toast.error(templatesCopy("invalidDate"));
                      return;
                    }
                    setDirty(true);
                    setHeader((old) => ({ ...old, ...next }));
                  }}
                >
                  {templatesCopy("apply")}
                </Button>
                <p className="text-xs text-muted">{templatesCopy("applyHelp")}</p>
              </div>
            ) : null}
            <FormField label={t("terms")}>
              <Textarea rows={5} value={header.terms} onChange={(e) => setH("terms", e.target.value)} />
            </FormField>
          </div>
          {internalNotesAccess !== "hidden" ? (
            <FormField label={t("internalNotes")}>
              <Textarea
                rows={5}
                readOnly={internalNotesAccess === "read"}
                value={header.internal_notes}
                onChange={(e) => setH("internal_notes", e.target.value)}
              />
            </FormField>
          ) : null}
        </CardBody>
      </Card>

      <div className="action-dock flex flex-wrap items-center gap-2 px-4 py-2.5">
        {mismatchedPrice ? (
          <Alert tone="warning" className="w-full">
            {tList("currencyMismatch")}
          </Alert>
        ) : null}
        {totals ? (
          <p className="me-auto flex items-baseline gap-2 text-sm text-muted" aria-live="polite">
            {t("grandTotal")}
            <strong className="text-lg font-semibold text-foreground tabular-nums">{money(totals.total)}</strong>
          </p>
        ) : null}
        <Button variant="outline" onClick={() => save(false)} loading={pending} disabled={mismatchedPrice}>
          {t("saveDraft")}
        </Button>
        <Button onClick={() => save(true)} loading={pending} disabled={items.length === 0 || mismatchedPrice}>
          {approvalRequired ? t("submitForApproval") : discountApproval("submit")}
        </Button>
      </div>
    </div>
  );
}
