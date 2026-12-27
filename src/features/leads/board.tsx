"use client";

import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { moveLeadStatus } from "./actions";

export function LeadBoard({ columns, readOnly }: { columns: KanbanColumn[]; readOnly: boolean }) {
  return (
    <KanbanBoard
      columns={columns}
      readOnly={readOnly}
      onMove={(id, statusId) => {
        const expected = columns.find((column) => column.items.some((item) => item.id === id))?.id;
        return moveLeadStatus(id, statusId, expected ?? statusId);
      }}
    />
  );
}
