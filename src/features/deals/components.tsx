"use client";

import { useFormatLocale } from "@/components/format-locale";
import { RotateCcw, ThumbsDown, Trash2, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { CurrencyInput, Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Select, type Option } from "@/components/ui/select";
import { cataloguePriceIn } from "@/features/quotations/list-price-model";
import { useAction } from "@/hooks/use-action";
import { cn, formatCurrency } from "@/lib/utils";
import {
  addDealProduct,
  moveDealStage,
  removeDealProduct,
  reopenDeal,
  syncDealValueFromProducts,
  winDeal,
} from "./actions";

const LOST_REASONS = ["price", "competitor", "timing", "budget", "unresponsive", "requirements", "other"] as const;

function useLostReasonPrompt() {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((v: { lostReason: string; lostNotes: string } | null) => void) | null>(null);
  const ask = () =>
    new Promise<{ lostReason: string; lostNotes: string } | null>((resolve) => {
      resolver.current = resolve;
      setOpen(true);
    });
  const close = (value: { lostReason: string; lostNotes: string } | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setOpen(false);
  };
  return { open, ask, close };
}

function LostReasonModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: (v: { lostReason: string; lostNotes: string } | null) => void;
}) {
  const t = useTranslations("deals");
  const tc = useTranslations("common");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !o && onClose(null)}
      size="sm"
      title={t("markLost")}
      description={t("lostReasonRequired")}
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)}>
            {tc("cancel")}
          </Button>
          <Button
            variant="danger"
            disabled={!reason}
            onClick={() => onClose({ lostReason: t(`lostReasons.${reason}` as "lostReasons.price"), lostNotes: notes })}
          >
            {t("markLost")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField label={t("lostReason")} required>
          <Select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="—"
            options={LOST_REASONS.map((r) => ({ value: r, label: t(`lostReasons.${r}`) }))}
          />
        </FormField>
        <FormField label={t("lostNotes")}>
          <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </FormField>
      </div>
    </Modal>
  );
}

function useWonPrompt() {
  const [asked, setAsked] = useState<{ name: string; value: number | null } | null>(null);
  const resolver = useRef<((value: string | null) => void) | null>(null);
  const ask = (deal: { name: string; value: number | null }) =>
    new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setAsked(deal);
    });
  const close = (value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setAsked(null);
  };
  return { asked, ask, close };
}

function WonModal({
  asked,
  currency,
  onClose,
}: {
  asked: { name: string; value: number | null } | null;
  currency: string;
  onClose: (value: string | null) => void;
}) {
  const t = useTranslations("deals");
  const tc = useTranslations("common");
  const [problem, setProblem] = useState(false);
  return (
    <Modal
      open={asked !== null}
      onOpenChange={(open) => !open && onClose(null)}
      size="sm"
      title={t("wonTitle")}
      description={asked?.name}
      footer={
        <>
          <Button variant="outline" onClick={() => onClose(null)}>
            {tc("cancel")}
          </Button>
          <Button type="submit" form="deal-won">
            <Trophy />
            {t("markWon")}
          </Button>
        </>
      }
    >
      <form
        id="deal-won"
        onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("value") ?? "").trim();
          const valid = value !== "" && Number(value) >= 0;
          setProblem(!valid);
          if (valid) onClose(value);
        }}
      >
        <FormField
          label={t("finalValue")}
          required
          hint={t("finalValueHint")}
          error={problem ? t("finalValueNeeded") : undefined}
        >
          <CurrencyInput name="value" currency={currency} defaultValue={asked?.value ?? ""} />
        </FormField>
      </form>
    </Modal>
  );
}

export function DealBoard({
  columns,
  readOnly,
  askValue = false,
}: {
  columns: KanbanColumn[];
  readOnly: boolean;
  /** Confirms the final value of a won deal, for people who may change it. */
  askValue?: boolean;
}) {
  const prompt = useLostReasonPrompt();
  const won = useWonPrompt();
  const [currency, setCurrency] = useState("");
  const dealOf = (id: string) => columns.flatMap((column) => column.items).find((item) => item.id === id);
  return (
    <>
      <KanbanBoard
        columns={columns}
        readOnly={readOnly}
        beforeMove={async (id, column) => {
          if (column.id.startsWith("lost:")) return prompt.ask();
          const deal = dealOf(id);
          if (!askValue || !column.id.startsWith("won:") || deal?.value === undefined || !deal.currency)
            return undefined;
          setCurrency(deal.currency);
          const finalValue = await won.ask({ name: deal.title, value: deal.value });
          return finalValue === null ? null : { finalValue };
        }}
        onMove={(id, columnId, extra) => {
          const stage = columnId.replace(/^(lost|won):/, "");
          if (extra?.finalValue !== undefined) return winDeal(id, stage, extra.finalValue, dealOf(id)?.value);
          return moveDealStage(id, stage, extra);
        }}
      />
      <LostReasonModal open={prompt.open} onClose={prompt.close} />
      <WonModal asked={won.asked} currency={currency} onClose={won.close} />
    </>
  );
}

export function DealStageControl({
  dealId,
  status,
  stageId,
  stages,
  closed = [],
  closedFrom,
  canEdit,
  deal,
}: {
  dealId: string;
  status: string;
  stageId: string;
  stages: { id: string; name: string; kind: string; probability: number }[];
  /** Stages this person's role may not move deals into. */
  closed?: string[];
  /** The open stage a won or lost deal was closed from. */
  closedFrom?: string | null;
  canEdit: boolean;
  /** Its name and value, when this person may change the value. */
  deal?: { name: string; value: number | null; currency: string };
}) {
  const t = useTranslations("deals");
  const access = useTranslations("stageAccess");
  const { run, pending } = useAction();
  const prompt = useLostReasonPrompt();
  const winning = useWonPrompt();
  const openStages = stages.filter((s) => s.kind === "open");
  const won = stages.find((s) => s.kind === "won" && !closed.includes(s.id));
  const lost = stages.find((s) => s.kind === "lost" && !closed.includes(s.id));
  const reopenable = openStages.filter((s) => !closed.includes(s.id));
  const reopenStage = reopenable.find((s) => s.id === closedFrom) ?? reopenable.at(-1);
  const currentIndex = openStages.findIndex((s) => s.id === stageId);

  return (
    <div className="space-y-3">
      <ol className="flex w-full overflow-x-auto rounded-lg border border-border" aria-label={t("stage")}>
        {openStages.map((s, i) => {
          const done = status === "won" || (status === "open" && i < currentIndex);
          const current = status === "open" && s.id === stageId;
          return (
            <li key={s.id} className="min-w-28 flex-1">
              <button
                type="button"
                disabled={!canEdit || pending || status !== "open" || current || closed.includes(s.id)}
                title={canEdit && closed.includes(s.id) ? access("closed") : undefined}
                onClick={() => void run(() => moveDealStage(dealId, s.id))}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "h-full w-full border-e border-border px-3 py-2 text-start text-xs transition-colors last:border-e-0 disabled:cursor-default",
                  current
                    ? "bg-primary text-primary-foreground"
                    : done
                      ? "bg-primary-soft text-primary-soft-foreground"
                      : "bg-surface text-muted hover:bg-surface-muted",
                )}
              >
                <span className="block truncate font-medium">{s.name}</span>
                <span>{s.probability}%</span>
              </button>
            </li>
          );
        })}
      </ol>
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          {status === "open" && won ? (
            <Button
              size="sm"
              variant="outline"
              className="text-success"
              loading={pending}
              onClick={async () => {
                if (!deal) return void run(() => moveDealStage(dealId, won.id));
                const value = await winning.ask(deal);
                if (value !== null)
                  void run(() => winDeal(dealId, won.id, value, deal.value), { successMessage: t("wonSaved") });
              }}
            >
              <Trophy />
              {t("markWon")}
            </Button>
          ) : null}
          {status === "open" && lost ? (
            <Button
              size="sm"
              variant="danger-outline"
              disabled={pending}
              onClick={async () => {
                const r = await prompt.ask();
                if (r) void run(() => moveDealStage(dealId, lost.id, r));
              }}
            >
              <ThumbsDown />
              {t("markLost")}
            </Button>
          ) : null}
          {status !== "open" && reopenStage ? (
            <Button
              size="sm"
              variant="outline"
              loading={pending}
              onClick={() => void run(() => reopenDeal(dealId, reopenStage.id))}
            >
              <RotateCcw />
              {t("reopen")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <LostReasonModal open={prompt.open} onClose={prompt.close} />
      <WonModal asked={winning.asked} currency={deal?.currency ?? ""} onClose={winning.close} />
    </div>
  );
}

export type DealProductRow = {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_rate: number;
  line_total: number;
};

export function DealProducts({
  dealId,
  lines,
  products,
  currency,
  canEdit,
}: {
  dealId: string;
  lines: DealProductRow[];
  products: (Option & { price: number; currency: string; tax: number })[];
  currency: string;
  canEdit: boolean;
}) {
  const t = useTranslations("quotations");
  const confirmText = useTranslations("confirmActions");
  const tc = useTranslations("common");
  const td = useTranslations("deals");
  const formatLocale = useFormatLocale();
  const { run, pending } = useAction();
  const [productId, setProductId] = useState("");
  const selected = products.find((p) => p.value === productId);
  const price = cataloguePriceIn(currency, selected);
  const total = lines.reduce((s, l) => s + Number(l.line_total), 0);
  return (
    <Card>
      <CardHeader
        title={td("products")}
        actions={
          canEdit && lines.length ? (
            <Button
              size="xs"
              variant="outline"
              loading={pending}
              onClick={() => void run(() => syncDealValueFromProducts(dealId))}
            >
              = {formatCurrency(total, currency, formatLocale)}
            </Button>
          ) : undefined
        }
      />
      {canEdit ? (
        <form
          className="grid gap-3 border-b border-border p-4 sm:grid-cols-[1fr_90px_140px_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void run(() =>
              addDealProduct(dealId, {
                product_id: productId || null,
                name: selected?.label ?? f.get("name"),
                quantity: f.get("quantity"),
                unit_price: f.get("unit_price"),
                tax_rate: selected?.tax ?? 5,
              }),
            );
          }}
        >
          <FormField label={t("item")}>
            <Select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              options={products}
              placeholder="—"
            />
          </FormField>
          <FormField label={t("quantity")}>
            <Input name="quantity" type="number" min="0.001" step="any" defaultValue="1" required />
          </FormField>
          <FormField
            label={t("unitPrice")}
            hint={
              selected && price === null
                ? td("otherCurrencyPrice", {
                    price: formatCurrency(selected.price, selected.currency, formatLocale),
                    currency,
                  })
                : undefined
            }
          >
            <CurrencyInput key={productId} name="unit_price" currency={currency} defaultValue={price ?? ""} required />
          </FormField>
          <Button type="submit" loading={pending} disabled={!productId}>
            {tc("add")}
          </Button>
        </form>
      ) : null}
      <ul className="divide-y divide-border">
        {lines.length === 0 ? <li className="px-5 py-4 text-sm text-muted">{td("noProducts")}</li> : null}
        {lines.map((l) => (
          <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span dir="auto" className="min-w-0 flex-1 truncate rtl:text-right">
              {l.name}
            </span>
            <span className="tabular text-xs text-muted">
              {Number(l.quantity)} × {formatCurrency(l.unit_price, currency, formatLocale)}
            </span>
            <span className="tabular w-28 text-end font-medium">
              {formatCurrency(l.line_total, currency, formatLocale)}
            </span>
            {canEdit ? (
              <ConfirmDialog
                destructive
                title={confirmText("dealProduct.title", { name: l.name })}
                body={confirmText("dealProduct.body")}
                confirmLabel={tc("remove")}
                cancelLabel={tc("cancel")}
                trigger={
                  <Button size="icon-sm" variant="ghost" aria-label={tc("remove")}>
                    <Trash2 />
                  </Button>
                }
                onConfirm={() => run(() => removeDealProduct(l.id))}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
