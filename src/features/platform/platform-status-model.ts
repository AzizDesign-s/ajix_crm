import { integrationHealthState } from "./integration-health-model";

export type PlatformStatus = "operational" | "issues" | "no_activity" | "worker_unverified" | "unknown";

// Scheduled daily; allow six hours of delay before the heartbeat is considered stale.
const maxWorkerAgeMs = 30 * 60 * 60 * 1000;

export function platformStatusFromSnapshot(data: unknown, failed: boolean): PlatformStatus {
  const view = integrationHealthState(data, failed);
  if (view.state === "error") return "unknown";
  if (view.state === "empty") return "no_activity";

  const { jobs, webhooks, worker } = view.snapshot;
  if (jobs.failed || jobs.dead || webhooks.failed || (worker && worker.outcome !== "succeeded")) return "issues";
  if (!worker?.last_success_at) return "worker_unverified";
  const age = Date.parse(view.snapshot.as_of) - Date.parse(worker.last_success_at);
  return age >= 0 && age <= maxWorkerAgeMs ? "operational" : "worker_unverified";
}
