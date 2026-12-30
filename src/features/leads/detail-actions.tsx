"use client";

import { ArrowRightLeft, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { RadioGroup, Checkbox } from "@/components/ui/controls";
import { FormField } from "@/components/ui/form-field";
import { CurrencyInput, DateInput, Input } from "@/components/ui/input";
import { ConfirmDialog, DropdownMenu, Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { convertLeadAction, deleteLead, moveLeadStatus } from "./actions";

export function LeadStatusSelect({
  leadId,
  statusId,
  options,
  disabled,
  unqualifiedIds,
  reasons,
}: {
  leadId: string;
  statusId: string;
  options: Option[];
  disabled?: boolean;
  unqualifiedIds: string[];
  reasons: Option[];
}) {
  const t = useTranslations("leads"),
    q = useTranslations("qualification"),
    tc = useTranslations("common");
  const { run, pending } = useAction();
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  return (
    <>
      <Select
        aria-label={t("status")}
        className="w-48"
        value={statusId}
        options={options}
        disabled={disabled || pending}
        onChange={(event) => {
          const next = event.target.value;
          if (unqualifiedIds.includes(next)) {
            setReason("");
            setTarget(next);
          } else void run(() => moveLeadStatus(leadId, next, statusId));
        }}
      />
      <Modal
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open && !pending) setTarget("");
        }}
        size="sm"
        title={q("reason")}
        description={q("chooseReason")}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setTarget("")}>
              {tc("cancel")}
            </Button>
            <Button
              loading={pending}
              disabled={!reason}
              onClick={() =>
                void run(() => moveLeadStatus(leadId, target, statusId, reason), { onSuccess: () => setTarget("") })
              }
            >
              {tc("save")}
            </Button>
          </>
        }
      >
        {reasons.length ? (
          <Select
            aria-label={q("reason")}
            placeholder={q("reason")}
            options={reasons}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={pending}
          />
        ) : (
          <p role="status">{q("noReasonOptions")}</p>
        )}
      </Modal>
    </>
  );
}

export function LeadActions({
  leadId,
  name,
  canEdit,
  canDelete,
  canConvert,
  converted,
  archived,
  contacts,
  companies,
  pipelines,
  defaults,
  currency,
}: {
  leadId: string;
  name: string;
  canEdit: boolean;
  canDelete: boolean;
  canConvert: boolean;
  converted: boolean;
  archived: boolean;
  contacts: Option[];
  companies: Option[];
  pipelines: { id: string; name: string; stages: { id: string; name: string; kind: string }[] }[];
  defaults: { companyName: string | null; value: number | null };
  currency: string;
}) {
  const t = useTranslations("leads");
  const tc = useTranslations("common");
  const td = useTranslations("deals");
  const locale = useLocale();
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [contactMode, setContactMode] = useState("new");
  const [companyMode, setCompanyMode] = useState(defaults.companyName ? "new" : "none");
  const [createDeal, setCreateDeal] = useState(true);
  const [missing, setMissing] = useState({ value: false, date: false });
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? "");
  const stages = pipelines.find((p) => p.id === pipelineId)?.stages.filter((s) => s.kind === "open") ?? [];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canEdit && !archived ? (
        <Link href={`/app/leads/${leadId}/edit`} className={buttonClass("outline")}>
          <Pencil />
          {tc("edit")}
        </Link>
      ) : null}
      {canConvert && !converted && !archived ? (
        <Button onClick={() => setOpen(true)}>
          <ArrowRightLeft />
          {t("convert")}
        </Button>
      ) : null}
      {canDelete ? (
        <DropdownMenu
          trigger={
            <Button variant="outline" size="icon" aria-label={tc("actions")}>
              <MoreHorizontal />
            </Button>
          }
          items={[
            ...(canDelete
              ? [
                  {
                    label: tc("delete"),
                    icon: <Trash2 />,
                    destructive: true,
                    onSelect: () => {
                      if (window.confirm(`${tc("areYouSure")} ${tc("cannotUndo")}`))
                        void run(() => deleteLead(leadId), { onSuccess: () => router.push(`/${locale}/app/leads`) });
                    },
                  },
                ]
              : []),
          ]}
        />
      ) : null}

      <Modal
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title={t("convertTitle", { name })}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button type="submit" form="convert-form" loading={pending}>
              {pending ? t("converting") : t("convert")}
            </Button>
          </>
        }
      >
        <form
          id="convert-form"
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (createDeal) {
              const missing = {
                value: !(Number(f.get("deal_value")) > 0),
                date: !f.get("expected_close_date"),
              };
              setMissing(missing);
              if (missing.value || missing.date) {
                const field = missing.value ? "deal_value" : "expected_close_date";
                (e.currentTarget.elements.namedItem(field) as HTMLElement | null)?.focus();
                return;
              }
            }
            void run(
              () =>
                convertLeadAction(leadId, {
                  contact_mode: contactMode,
                  contact_id: f.get("contact_id"),
                  company_mode: companyMode,
                  company_id: f.get("company_id"),
                  company_name: f.get("company_name"),
                  create_deal: createDeal,
                  deal_name: f.get("deal_name"),
                  deal_value: f.get("deal_value"),
                  pipeline_id: pipelineId,
                  stage_id: f.get("stage_id"),
                  expected_close_date: f.get("expected_close_date"),
                }),
              {
                successMessage: t("convertSuccess"),
                onSuccess: (r) => {
                  setOpen(false);
                  router.push(`/${locale}${r.deal_id ? `/app/deals/${r.deal_id}` : `/app/contacts/${r.contact_id}`}`);
                },
              },
            );
          }}
        >
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{t("convertContact")}</h3>
            <RadioGroup
              value={contactMode}
              onValueChange={setContactMode}
              className="sm:grid-cols-2"
              options={[
                { value: "new", label: t("createNewContact") },
                { value: "existing", label: t("linkExistingContact") },
              ]}
            />
            {contactMode === "existing" ? (
              <FormField label={td("contact")} required>
                <Select name="contact_id" options={contacts} placeholder="—" />
              </FormField>
            ) : null}
          </section>
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">{t("convertCompany")}</h3>
            <RadioGroup
              value={companyMode}
              onValueChange={setCompanyMode}
              className="sm:grid-cols-3"
              options={[
                { value: "none", label: t("noCompany") },
                { value: "new", label: t("createNewCompany") },
                { value: "existing", label: t("linkExistingCompany") },
              ]}
            />
            {companyMode === "new" ? (
              <FormField label={tc("company")}>
                <Input name="company_name" defaultValue={defaults.companyName ?? ""} />
              </FormField>
            ) : null}
            {companyMode === "existing" ? (
              <FormField label={tc("company")} required>
                <Select name="company_id" options={companies} placeholder="—" />
              </FormField>
            ) : null}
          </section>
          <section className="space-y-3">
            <Checkbox label={t("createDeal")} checked={createDeal} onCheckedChange={(v) => setCreateDeal(Boolean(v))} />
            {createDeal ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label={t("dealName")} className="sm:col-span-2">
                  <Input name="deal_name" placeholder={`${defaults.companyName ?? name} — …`} />
                </FormField>
                <FormField label={td("pipeline")}>
                  <Select
                    value={pipelineId}
                    onChange={(e) => setPipelineId(e.target.value)}
                    options={pipelines.map((p) => ({ value: p.id, label: p.name }))}
                  />
                </FormField>
                <FormField label={td("stage")}>
                  <Select name="stage_id" options={stages.map((s) => ({ value: s.id, label: s.name }))} />
                </FormField>
                <FormField
                  label={tc("value")}
                  required
                  hint={t("dealValueHint")}
                  error={missing.value ? t("dealValueNeeded") : undefined}
                >
                  <CurrencyInput name="deal_value" currency={currency} defaultValue={defaults.value ?? ""} />
                </FormField>
                <FormField label={td("expectedClose")} required error={missing.date ? t("dealDateNeeded") : undefined}>
                  <DateInput name="expected_close_date" />
                </FormField>
              </div>
            ) : null}
          </section>
        </form>
      </Modal>
    </div>
  );
}

export function DeleteConfirm({
  label,
  onConfirm,
  title,
  cancel,
}: {
  label: string;
  title: string;
  cancel: string;
  onConfirm: () => Promise<boolean | void>;
}) {
  return (
    <ConfirmDialog
      trigger={
        <Button variant="danger-outline" size="sm">
          {label}
        </Button>
      }
      title={title}
      confirmLabel={label}
      cancelLabel={cancel}
      onConfirm={onConfirm}
      destructive
    />
  );
}
