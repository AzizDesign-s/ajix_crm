export const workspaceSetupSteps = [
  { key: "profile", optional: false, href: "/app/settings/general", permission: "settings.manage" },
  { key: "branding", optional: true, href: "/app/settings/general", permission: "settings.manage" },
  { key: "business", optional: false, href: "/app/settings/general", permission: "settings.manage" },
  { key: "sales", optional: true, href: "/app/settings/pipelines", permission: "pipelines.manage" },
  { key: "team", optional: true, href: "/app/team", permission: "team.manage" },
  { key: "import", optional: true, href: "/app/leads/import", permission: "leads.import" },
  { key: "integrations", optional: true, href: "/app/marketing", permission: "marketing.manage" },
  { key: "review", optional: false, href: "/app/help", permission: "settings.manage" },
] as const;
export type SetupStep = (typeof workspaceSetupSteps)[number];
export function workspaceSetupState(saved: Record<string, unknown>, key: string) {
  return saved[key] === "reviewed"
    ? ("reviewed" as const)
    : saved[key] === "skipped"
      ? ("skipped" as const)
      : ("pending" as const);
}
/** Steps already done in the workspace count as reviewed, also when nobody ticked them or they were skipped. */
export function withFinishedSteps(saved: Record<string, unknown>, finished: ReadonlySet<string>) {
  return { ...saved, ...Object.fromEntries([...finished].map((key) => [key, "reviewed"])) };
}
export function setupReadyForReview(saved: Record<string, unknown>, step: SetupStep) {
  return (
    step.key !== "review" ||
    (workspaceSetupState(saved, "profile") === "reviewed" && workspaceSetupState(saved, "business") === "reviewed")
  );
}
export function guidedWorkspaceStep(
  saved: Record<string, unknown>,
  accessible: readonly SetupStep[],
  requested?: string,
) {
  const explicit = accessible.find((step) => step.key === requested);
  if (explicit) return explicit;
  const pending = accessible.filter(
    (step) => workspaceSetupState(saved, step.key) === "pending" && setupReadyForReview(saved, step),
  );
  return pending.find((step) => !step.optional) ?? pending[0] ?? accessible[0] ?? null;
}
export function nextGuidedWorkspaceStep(
  saved: Record<string, unknown>,
  accessible: readonly SetupStep[],
  current: string,
) {
  const candidates = accessible.filter(
    (step) =>
      step.key !== current && workspaceSetupState(saved, step.key) === "pending" && setupReadyForReview(saved, step),
  );
  return candidates.find((step) => !step.optional) ?? candidates[0] ?? null;
}
