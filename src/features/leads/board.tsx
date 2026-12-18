"use client";

import { KanbanBoard, type KanbanColumn } from "@/components/kanban/kanban-board";
import { moveLeadStatus } from "./actions";

export function LeadBoard({ columns, readOnly }: { columns: KanbanColumn[]; readOnly: boolean }) {
  return <KanbanBoard columns={columns} readOnly={readOnly} onMove={(id, statusId) => moveLeadStatus(id, statusId)} />;
}
