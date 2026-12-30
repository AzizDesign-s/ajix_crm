"use client";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  OptimusCreateFrame,
  OptimusCreateRail,
  OptimusCreateSection,
  OptimusField,
  optimusCreateButtonClass,
} from "@/components/platform/optimus-create-form";
import { Alert } from "@/components/ui/feedback";
import { Breadcrumb } from "@/components/ui/page-header";
import { Input, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link, useRouter } from "@/i18n/navigation";
import { computeInvoice } from "@/lib/money";
import { formatCurrency, isoDatePlusDays } from "@/lib/utils";
import { packageLine, replaceableLine, type InvoicePackage } from "./invoice-package-line";
import { invoiceDraftSchema } from "./invoice-draft";
import { saveInvoiceDraft } from "./invoice-draft-actions";
import { commercialCopy } from "./commercial-copy";
import { operationsCopy } from "./operations-copy";

export type InvoiceLine = {
  description: string;
  quantity: string;
  unit_price: string;
  discount_amount: string;
  tax_rate: string;
};
export type InvoiceDraftDetails = {
  id: string;
  organization_id: string;
  issue_date: string;
  due_date: string;
  notes: string;
  items: InvoiceLine[];
};
type Row = InvoiceLine & { rowId: number };
const blankLine = (): InvoiceLine => ({
  description: "",
  quantity: "1",
  unit_price: "",
  discount_amount: "0",
  tax_rate: "5",
});
export function InvoiceBuilder({
  organizations,
  defaultOrg,
  initial,
  defaultDueDays = 14,
}: {
  organizations: (Option & { currency: string; package?: InvoicePackage })[];
  defaultOrg?: string;
  initial?: InvoiceDraftDetails;
  defaultDueDays?: number;
}) {
  const locale = useLocale(),
    c = operationsCopy(locale);
  const t = useTranslations("admin"),
    tc = useTranslations("common"),
    tq = useTranslations("quotations");
  const nav = useTranslations("nav");
  const router = useRouter();
  const { run, pending } = useAction();
  const [org, setOrg] = useState(
    initial?.organization_id ?? (organizations.some((x) => x.value === defaultOrg) ? defaultOrg : "") ?? "",
  );
  const selected = organizations.find((x) => x.value === org);
  const [fields, setFields] = useState(() => ({
    issue_date: initial?.issue_date ?? isoDatePlusDays(0),
    due_date: initial?.due_date ?? isoDatePlusDays(defaultDueDays),
    notes: initial?.notes ?? "",
  }));
  const [filled, setFilled] = useState<InvoiceLine | null>(() =>
    !initial && selected?.package ? packageLine(selected.package, locale) : null,
  );
  const [lines, setLines] = useState<Row[]>(() =>
    (initial?.items.length ? initial.items : [filled ?? blankLine()]).map((l, i) => ({ ...l, rowId: i })),
  );
  const [nextRowId, setNextRowId] = useState(lines.length);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const href = initial ? "/admin/billing/" + initial.id : "/admin/billing";
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const totals = (() => {
    try {
      const values = lines.map((l) => ({
        quantity: l.quantity || "0",
        unitPrice: l.unit_price || "0",
        discountAmount: l.discount_amount || "0",
        taxRate: l.tax_rate || "0",
      }));
      if (
        values.some(
          (v) =>
            Object.values(v).some((x) => Number(x) < 0) ||
            Number(v.taxRate) > 100 ||
            Number(v.discountAmount) > Number(computeInvoice([v]).subtotal),
        )
      )
        return null;
      return computeInvoice(values);
    } catch {
      return null;
    }
  })();
  const change = () => {
    setDirty(true);
    if (Object.keys(errors).length) setErrors({});
  };
  const edit = (rowId: number, key: keyof InvoiceLine, value: string) => {
    change();
    setLines((prev) => prev.map((l) => (l.rowId === rowId ? { ...l, [key]: value } : l)));
  };
  const submit = () => {
    const raw = {
      id: initial?.id,
      organization_id: org,
      currency: selected?.currency ?? "",
      ...fields,
      issue: false,
      items: lines.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unit_price: l.unit_price === "" ? undefined : l.unit_price,
        discount_amount: l.discount_amount || "0",
        tax_rate: l.tax_rate || "0",
      })),
    };
    const parsed = invoiceDraftSchema.safeParse(raw);
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const e of parsed.error.issues) {
        map[e.path.join(".")] =
          e.message === "date_order"
            ? c.dateError
            : e.message === "discount_exceeds_line"
              ? c.discountError
              : c.fixFields;
      }
      setErrors(map);
      return;
    }
    void run(() => saveInvoiceDraft(parsed.data), {
      successMessage: tc("saved"),
      onSuccess: (res) => {
        setDirty(false);
        router.push("/admin/billing/" + res.id);
      },
    });
  };
  const money = (v: string) => (selected ? formatCurrency(v, selected.currency, locale) : v);
  const labels = {
    description: tc("description"),
    quantity: tq("quantity"),
    unit_price: tq("unitPrice"),
    discount_amount: commercialCopy(locale).discountAmount,
    tax_rate: tq("tax"),
  };
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <OptimusCreateFrame
        buddy={!initial}
        title={initial ? c.editDraft : t("invoiceNew")}
        titleLevel={initial ? 2 : 1}
        breadcrumbs={
          !initial ? (
            <Breadcrumb items={[{ label: nav("billing"), href: "/admin/billing" }, { label: t("invoiceNew") }]} />
          ) : undefined
        }
        description={c.draftHelp}
        aside={
          <div className="space-y-4">
            <OptimusCreateRail
              label={locale === "ar" ? "\u0627\u0644\u0623\u0642\u0633\u0627\u0645" : "Sections"}
              items={[
                { key: "recipient", title: t("organization"), href: "#invoice-recipient" },
                { key: "lines", title: tq("addItem"), href: "#invoice-lines" },
                { key: "notes", title: tc("notes"), href: "#invoice-notes" },
              ]}
            />
            <OptimusCreateSection title={c.invoicePreview}>
              {" "}
              <dl className="space-y-2 text-sm" aria-live="polite">
                {[
                  ["subtotal", tq("subtotal")],
                  ["discount", tq("discountTotal")],
                  ["tax", tq("taxTotal")],
                  ["total", tq("grandTotal")],
                ].map(([key, label]) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd className="tabular font-semibold">
                      {totals ? money(totals[key as keyof typeof totals]) : "—"}
                    </dd>
                  </div>
                ))}
              </dl>
            </OptimusCreateSection>
          </div>
        }
        footer={
          <>
            {" "}
            <Link
              href={href}
              className={optimusCreateButtonClass("secondary")}
              onClick={(e) => {
                if (dirty && !window.confirm(tc("unsavedChanges"))) e.preventDefault();
              }}
            >
              {tc("cancel")}
            </Link>
            <Button size="md" type="submit" loading={pending}>
              {c.saveDraft}
            </Button>
          </>
        }
      >
        <OptimusCreateSection titleId="invoice-recipient" title={t("organization")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <OptimusField label={t("organization")} help={c.selectOrganization} required error={errors.organization_id}>
              <Select
                value={org}
                disabled={Boolean(initial)}
                onChange={(e) => {
                  change();
                  setOrg(e.target.value);
                  // The customer's own package becomes the first line, unless somebody already typed there.
                  const pkg = organizations.find((x) => x.value === e.target.value)?.package;
                  const line = pkg ? packageLine(pkg, locale) : null;
                  setLines((prev) =>
                    prev.length === 1 && replaceableLine(prev[0]!, filled)
                      ? [{ ...(line ?? blankLine()), rowId: prev[0]!.rowId }]
                      : prev,
                  );
                  setFilled(line);
                }}
                options={[{ value: "", label: c.selectOrganization }, ...organizations]}
              />
            </OptimusField>
            <OptimusField label={tc("currency")} help={t("organization")} error={errors.currency}>
              <Input value={selected?.currency ?? "—"} readOnly />
            </OptimusField>
            <OptimusField label={tq("issueDate")} help={tq("issueDate")} required error={errors.issue_date}>
              <Input
                type="date"
                value={fields.issue_date}
                onChange={(e) => {
                  change();
                  setFields((f) => ({ ...f, issue_date: e.target.value }));
                }}
              />
            </OptimusField>
            <OptimusField label={t("dueDate")} help={c.dateError} required error={errors.due_date}>
              <Input
                type="date"
                min={fields.issue_date || undefined}
                value={fields.due_date}
                onChange={(e) => {
                  change();
                  setFields((f) => ({ ...f, due_date: e.target.value }));
                }}
              />
            </OptimusField>
          </div>
        </OptimusCreateSection>
        <OptimusCreateSection titleId="invoice-lines" title={tq("addItem")} description={c.lineLimit}>
          <div className="space-y-3">
            {!initial && selected ? (
              <p role="status" className="text-sm text-muted">
                {selected.package ? t("invoicePackageFilled") : t("invoiceNoPackage")}
              </p>
            ) : null}
            {lines.map((l, i) => (
              <fieldset key={l.rowId} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-semibold">
                  {c.line} {i + 1}
                </legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {(Object.keys(labels) as (keyof InvoiceLine)[]).map((k) => (
                    <OptimusField
                      key={k}
                      label={labels[k]}
                      help={labels[k]}
                      error={errors["items." + i + "." + k]}
                      required={k === "description" || k === "quantity" || k === "unit_price"}
                    >
                      <Input
                        type={k === "description" ? "text" : "number"}
                        min={k === "description" ? undefined : k === "quantity" ? 0.001 : 0}
                        max={k === "tax_rate" ? 100 : undefined}
                        maxLength={k === "description" ? 300 : undefined}
                        step={k === "description" ? undefined : k === "quantity" ? "0.001" : "0.01"}
                        value={l[k]}
                        onChange={(e) => edit(l.rowId, k, e.target.value)}
                      />
                    </OptimusField>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="self-end sm:justify-self-end"
                    disabled={lines.length === 1}
                    aria-label={tc("remove") + " " + c.line + " " + (i + 1)}
                    onClick={() => {
                      change();
                      setLines((prev) => prev.filter((x) => x.rowId !== l.rowId));
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </fieldset>
            ))}
            {errors.items ? <Alert tone="danger">{errors.items}</Alert> : null}
            <Button
              variant="outline"
              size="sm"
              disabled={lines.length >= 50}
              title={c.lineLimit}
              onClick={() => {
                change();
                setLines((prev) => [...prev, { ...blankLine(), rowId: nextRowId }]);
                setNextRowId((n) => n + 1);
              }}
            >
              <Plus />
              {tq("addItem")}
            </Button>
          </div>
        </OptimusCreateSection>
        <OptimusCreateSection titleId="invoice-notes" title={tc("notes")}>
          <OptimusField label={tc("notes")} help={c.draftHelp} error={errors.notes}>
            <Textarea
              rows={3}
              maxLength={2000}
              value={fields.notes}
              onChange={(e) => {
                change();
                setFields((f) => ({ ...f, notes: e.target.value }));
              }}
            />
          </OptimusField>
        </OptimusCreateSection>
        {Object.keys(errors).length ? <Alert tone="danger">{c.fixFields}</Alert> : null}
      </OptimusCreateFrame>
    </form>
  );
}
