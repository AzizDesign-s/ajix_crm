"use client";

import { useFormatLocale } from "@/components/format-locale";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { GripVertical, Lock, MoveRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge, toneOf } from "@/components/ui/badge";
import { DropdownMenu } from "@/components/ui/overlay";
import { Link } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/errors";
import { cn, formatCompactCurrency } from "@/lib/utils";
import { loadedCurrencySubtotal } from "./kanban-summary-model";

export type KanbanItem = {
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
  owner?: string | null;
  value?: number | null;
  currency?: string;
  badge?: { label: string; tone?: string } | null;
  meta?: string | null;
};

export type KanbanColumn = {
  id: string;
  title: string;
  tone?: string;
  items: KanbanItem[];
  locked?: boolean;
  footer?: ReactNode;

  currency?: string;
  /** Items may leave this column, but this person may not move items into it. */
  noEntry?: string;
};

function Card({
  item,
  columns,
  onMove,
  dragging,
  disabled,
}: {
  item: KanbanItem;
  columns: KanbanColumn[];
  onMove: (id: string, to: string) => void;
  dragging?: boolean;
  disabled?: boolean;
}) {
  const t = useTranslations("deals");
  const formatLocale = useFormatLocale();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, disabled });
  return (
    <article
      ref={setNodeRef}
      className={cn(
        "group rounded-lg border border-border bg-surface p-3 shadow-xs transition-shadow hover:shadow-md",
        (isDragging || dragging) && "opacity-60 ring-2 ring-primary",
      )}
    >
      <div className="flex items-start gap-2">
        {!disabled ? (
          <button
            type="button"
            className="mt-0.5 cursor-grab touch-none text-subtle hover:text-foreground active:cursor-grabbing"
            aria-label={`Drag ${item.title}`}
            {...listeners}
            {...attributes}
          >
            <GripVertical className="size-4" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <Link href={item.href} className="line-clamp-2 text-sm font-medium hover:text-primary">
            {item.title}
          </Link>
          {item.subtitle ? <p className="truncate text-xs text-muted">{item.subtitle}</p> : null}
        </div>
        {!disabled ? (
          <DropdownMenu
            trigger={
              <button
                type="button"
                className="rounded p-0.5 text-subtle opacity-70 group-hover:opacity-100 hover:bg-surface-muted hover:text-foreground focus:opacity-100"
                aria-label={`${t("moveTo")}: ${item.title}`}
              >
                <MoveRight className="size-4 rtl:rotate-180" />
              </button>
            }
            items={[
              { type: "label", label: t("moveTo") },
              ...columns
                .filter((c) => !c.locked && !c.noEntry && !c.items.some((i) => i.id === item.id))
                .map((c) => ({ label: c.title, onSelect: () => onMove(item.id, c.id) })),
            ]}
          />
        ) : null}
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {item.badge ? <Badge tone={toneOf(item.badge.tone)}>{item.badge.label}</Badge> : null}
          {item.meta ? <span className="truncate text-2xs text-muted">{item.meta}</span> : null}
        </div>
        <div className="flex items-center gap-1.5">
          {item.value != null && item.currency && Number.isFinite(item.value) ? (
            <span className="tabular text-xs font-semibold">
              {formatCompactCurrency(item.value, item.currency, formatLocale)}
            </span>
          ) : null}
          {item.owner ? <Avatar name={item.owner} size="xs" /> : null}
        </div>
      </div>
    </article>
  );
}

function Column({ column, children, count }: { column: KanbanColumn; children: ReactNode; count: number }) {
  const formatLocale = useFormatLocale();
  const t = useTranslations("workspaceKanban");
  const subtotal = column.currency ? loadedCurrencySubtotal(column.items, column.currency) : null;
  const { setNodeRef, isOver } = useDroppable({ id: column.id, disabled: column.locked || Boolean(column.noEntry) });
  const toneBar =
    {
      blue: "bg-info",
      violet: "bg-brand-sky",
      indigo: "bg-primary",
      amber: "bg-warning",
      green: "bg-success",
      red: "bg-danger",
      slate: "bg-subtle",
    }[column.tone ?? "slate"] ?? "bg-subtle";
  return (
    <section
      ref={setNodeRef}
      aria-label={column.title}
      className={cn(
        "flex w-[85vw] shrink-0 snap-start flex-col rounded-xl border border-border bg-surface-muted/50 sm:w-72",
        isOver && "border-primary bg-primary-soft/40",
      )}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className={cn("h-3 w-1 rounded-full", toneBar)} aria-hidden />
        <h2 className="flex-1 truncate text-sm font-semibold">{column.title}</h2>
        {column.noEntry ? (
          <span title={column.noEntry}>
            <Lock className="size-3.5 text-muted" aria-hidden />
            <span className="sr-only">{column.noEntry}</span>
          </span>
        ) : null}
        <span className="tabular rounded-full bg-surface px-2 text-xs text-muted">{count}</span>
      </header>
      {subtotal !== null && column.currency ? (
        <p className="tabular px-3 pb-2 text-xs text-muted">
          {t("loadedSubtotal", { currency: column.currency })}:{" "}
          {formatCompactCurrency(subtotal, column.currency, formatLocale)}
        </p>
      ) : null}
      <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3">{children}</div>
      {column.footer}
    </section>
  );
}

/**
 * Accessible Kanban: drag with pointer/touch/keyboard (space to lift, arrows,
 * space to drop) or use each card's "Move to" menu. Moves are optimistic and
 * rolled back if the server rejects them (stage validation happens server-side).
 */
export function KanbanBoard({
  columns: initial,
  onMove,
  readOnly = false,
  beforeMove,
}: {
  columns: KanbanColumn[];
  onMove: (itemId: string, columnId: string, extra?: Record<string, string>) => Promise<ActionResult<unknown>>;
  readOnly?: boolean;
  /** Return extra data (e.g. lost reason) or null to cancel. */
  beforeMove?: (itemId: string, column: KanbanColumn) => Promise<Record<string, string> | null | undefined>;
}) {
  const [columns, setColumns] = useState(initial);
  const [active, setActive] = useState<KanbanItem | null>(null);
  // Reset local (optimistic) columns when the server sends new data.
  const [source, setSource] = useState(initial);
  if (source !== initial) {
    setSource(initial);
    setColumns(initial);
  }
  const tk = useTranslations("workspaceKanban");
  const cardName = (id: string | number) =>
    columns.flatMap((c) => c.items).find((item) => item.id === String(id))?.title ?? "";
  const columnName = (id: string | number) => columns.find((c) => c.id === String(id))?.title ?? "";
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const move = async (itemId: string, toId: string) => {
    if (readOnly) return;
    const from = columns.find((c) => c.items.some((i) => i.id === itemId));
    const to = columns.find((c) => c.id === toId);
    if (!from || !to || from.id === to.id || to.locked || to.noEntry) return;
    let extra: Record<string, string> | undefined;
    if (beforeMove) {
      const r = await beforeMove(itemId, to);
      if (r === null) return;
      extra = r ?? undefined;
    }
    const item = from.items.find((i) => i.id === itemId)!;
    const snapshot = columns;
    setColumns((cols) =>
      cols.map((c) =>
        c.id === from.id
          ? { ...c, items: c.items.filter((i) => i.id !== itemId) }
          : c.id === to.id
            ? { ...c, items: [item, ...c.items] }
            : c,
      ),
    );
    const result = await onMove(itemId, toId, extra);
    if (!result.ok) {
      setColumns(snapshot);
      toast.error(result.error);
    }
  };

  const onDragStart = (e: DragStartEvent) =>
    setActive(columns.flatMap((c) => c.items).find((i) => i.id === e.active.id) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    if (e.over) void move(String(e.active.id), String(e.over.id));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{
        screenReaderInstructions: { draggable: tk("dragInstructions") },
        announcements: {
          onDragStart: ({ active: card }) => tk("dragStart", { card: cardName(card.id) }),
          onDragOver: ({ active: card, over }) =>
            over
              ? tk("dragOver", { card: cardName(card.id), column: columnName(over.id) })
              : tk("dragOutside", { card: cardName(card.id) }),
          onDragEnd: ({ active: card, over }) =>
            over
              ? tk("dragEnd", { card: cardName(card.id), column: columnName(over.id) })
              : tk("dragCancel", { card: cardName(card.id) }),
          onDragCancel: ({ active: card }) => tk("dragCancel", { card: cardName(card.id) }),
        },
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <div
        className="relative -mx-2 flex snap-x snap-mandatory gap-3 overflow-x-auto px-2 pb-4 sm:mx-0 sm:px-0"
        style={{ minHeight: "60vh" }}
      >
        {columns.map((col) => (
          <Column key={col.id} column={col} count={col.items.length}>
            {col.items.map((item) => (
              <Card
                key={item.id}
                item={item}
                columns={columns}
                onMove={(id, to) => void move(id, to)}
                disabled={readOnly || col.locked}
              />
            ))}
          </Column>
        ))}
      </div>
      <DragOverlay>
        {active ? (
          <div className="w-72 rotate-2">
            <Card item={active} columns={[]} onMove={() => undefined} dragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
