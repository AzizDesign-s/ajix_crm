"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { UnsavedNavigationGuard } from "@/components/forms/unsaved-navigation-guard";
import { OptimusCreateSection } from "@/components/platform/optimus-create-form";
import { editableQuotationInternalNote, type QuotationNoteAccess } from "./internal-note-model";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { DateInput, Input, Textarea } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Select, type Option } from "@/components/ui/select";
import { contactAfterCompany, contactsForCompany, type ContactOption } from "./contact-choice";
import { QuickCustomer } from "./quick-customer";
import { LineItems, linePayload, lineTotals, newLine, type BuilderItem, type CatalogueItem } from "./line-items";
import { CURRENCIES } from "@/config/site";
import { formatCurrency } from "@/lib/utils";
import { createQuotationAction, saveQuotationDraftAction, submitQuotationAction } from "./actions";

import { QuoteListPrice } from "./list-price-picker";
import { canApplyVerifiedListPrice } from "./list-price-model";

import { applyTemplateTerms, type QuoteTermsTemplate } from "./terms-template-model";

export type { BuilderItem, CatalogueItem };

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

  const totals = useMemo(() => lineTotals(items), [items]);

  const update = (key: string, patch: Partial<BuilderItem>) => {
    setDirty(true);
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  };
  const add = (item?: CatalogueItem) => {
    setDirty(true);
    setItems((list) => [...list, newLine(item, defaultVat)]);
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
    items: linePayload(items),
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

      <LineItems
        items={items}
        catalogue={catalogue}
        currency={header.currency}
        errors={errors}
        onAdd={add}
        onUpdate={update}
        onRemove={(key) => {
          setDirty(true);
          setItems((list) => list.filter((item) => item.key !== key));
        }}
        priceExtra={(item) =>
          priceListsAvailable && item.product_id ? (
            <QuoteListPrice
              key={
                header.currency + ":" + item.product_id + ":" + item.unit_price + ":" + (item.copiedPriceCurrency ?? "")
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
          ) : null
        }
      />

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
