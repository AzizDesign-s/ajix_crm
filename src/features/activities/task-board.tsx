"use client";

import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { setActivityStatus } from "@/features/records/actions";

export function TaskBoard({ columns, readOnly }: { columns: KanbanColumn[]; readOnly: boolean }) {
  return (
    <KanbanBoard
      columns={columns}
      readOnly={readOnly}
      onMove={(id, status) => setActivityStatus(id, status as "open" | "in_progress" | "completed" | "cancelled")}
    />
  );
}
