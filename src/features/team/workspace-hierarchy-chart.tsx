import { Avatar } from "@/components/ui/avatar";
import type { ReportingBranch } from "./workspace-reporting-hierarchy";

function ChartNodes({
  nodes,
  unnamed,
  nested = false,
}: {
  nodes: ReportingBranch[];
  unnamed: string;
  nested?: boolean;
}) {
  return (
    <ul
      className={
        "flex w-max items-start justify-center gap-5 " + (nested ? "relative border-t border-border pt-5" : "p-3")
      }
    >
      {nodes.map((node) => (
        <li key={node.id} className="relative flex min-w-44 flex-col items-center">
          {nested ? <span aria-hidden className="absolute -top-5 h-5 w-px bg-border" /> : null}
          <div className="flex w-44 items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 shadow-xs">
            <span aria-hidden="true">
              <Avatar name={node.name ?? unnamed} size="sm" />
            </span>
            <bdi className="min-w-0 text-sm font-medium break-words">{node.name ?? unnamed}</bdi>
          </div>
          {node.reports.length ? (
            <>
              <span aria-hidden className="h-5 w-px bg-border" />
              <ChartNodes nodes={node.reports} unnamed={unnamed} nested />
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
/** Same authorized forest as the nested list; visual connector lines do not change relationships or permissions. */
export function WorkspaceHierarchyChart({
  nodes,
  unnamed,
  label,
}: {
  nodes: ReportingBranch[];
  unnamed: string;
  label: string;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="max-w-full min-w-0 overflow-x-auto rounded-lg border border-border bg-surface-muted/30 p-2 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ChartNodes nodes={nodes} unnamed={unnamed} />
    </div>
  );
}
