export const workspaceOptionalNotices = ["lead.captured", "task.overdue"] as const;

export function workspaceHiddenNoticeFilter(raw: unknown) {
  if (!Array.isArray(raw)) return null;
  const allowed = workspaceOptionalNotices.filter((type) => raw.includes(type));
  return allowed.length ? "(" + allowed.join(",") + ")" : null;
}
