"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { Button } from "./button";
import { reorderPreference } from "./sortable-preference-model";

/** Shared draft/local preference ordering. Protected entries never appear in items. */
export function SortablePreferenceList({
  items,
  labels,
  onOrder,
  children,
}: {
  items: readonly string[];
  labels: ReadonlyMap<string, string>;
  onOrder: (next: string[]) => void;
  children: ReactNode;
}) {
  const t = useTranslations("preferenceSort");
  const id = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const label = (value: string | number) => labels.get(String(value)) ?? t("item");
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{
        screenReaderInstructions: { draggable: t("instructions") },
        announcements: {
          onDragStart: ({ active }) => t("picked", { item: label(active.id) }),
          onDragOver: ({ active, over }) =>
            over && items.includes(String(over.id))
              ? t("over", { item: label(active.id), position: items.indexOf(String(over.id)) + 1 })
              : t("noTarget"),
          onDragEnd: ({ active, over }) =>
            over && items.includes(String(over.id))
              ? t("dropped", { item: label(active.id), position: items.indexOf(String(over.id)) + 1 })
              : t("cancelled"),
          onDragCancel: () => t("cancelled"),
        },
      }}
      onDragEnd={({ active, over }) => {
        if (!over) return;
        const next = reorderPreference(items, String(active.id), String(over.id));
        if (next) onOrder(next);
      }}
    >
      <SortableContext items={[...items]} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

export function SortablePreferenceRow({
  id,
  label,
  disabled = false,
  children,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("preferenceSort");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });
  return (
    <div
      ref={setNodeRef}
      className={
        "flex items-center justify-between gap-2 rounded " +
        (isDragging ? "relative z-10 bg-surface-elevated ring-1 ring-primary" : "")
      }
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      {!disabled ? (
        <Button
          ref={setActivatorNodeRef}
          type="button"
          variant="ghost"
          size="icon-sm"
          className="cursor-grab touch-none active:cursor-grabbing"
          {...attributes}
          {...listeners}
          aria-label={t("drag", { item: label })}
          title={t("drag", { item: label })}
        >
          <GripVertical aria-hidden />
        </Button>
      ) : null}
      {children}
    </div>
  );
}
