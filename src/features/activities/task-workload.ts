import { activityLens } from "./task-view";
export const workloadKinds = ["total", "open", "overdue", "completed"] as const;
export type WorkloadKind = (typeof workloadKinds)[number];
export function workloadFilter(kind: WorkloadKind) {
  switch (kind) {
    case "open":
      return { due: "pending", status: null };
    case "overdue":
      return { due: "overdue", status: null };
    case "completed":
      return { due: "completed", status: null };
    case "total":
      return { due: null, status: "all" };
  }
}
export function workloadLens(kind: WorkloadKind, timezone: string, now: Date) {
  const { due, status } = workloadFilter(kind);
  return activityLens(due ?? undefined, status ?? undefined, timezone, now);
}
export function verifiedWorkloadCount(result: { error: unknown; count: number | null }) {
  return !result.error && typeof result.count === "number" && Number.isSafeInteger(result.count) && result.count >= 0
    ? result.count
    : null;
}
