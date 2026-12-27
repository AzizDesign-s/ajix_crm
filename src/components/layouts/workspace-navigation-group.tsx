import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import dashboardShell from "./dashboard-shell.module.css";

export function isNavigationGroupExpanded(
  state: { closed: boolean; pathname: string } | null,
  active: boolean,
  pathname: string,
  rail: boolean,
) {
  return rail || !state?.closed || (active && state.pathname !== pathname);
}

export function WorkspaceNavigationGroup({
  label,
  pathname,
  active,
  rail,
  children,
}: {
  label: string;
  pathname: string;
  active: boolean;
  rail: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const [state, setState] = useState<{ closed: boolean; pathname: string } | null>(null);
  const expanded = isNavigationGroupExpanded(state, active, pathname, rail);
  return (
    <div>
      {!rail ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setState({ closed: expanded, pathname })}
          className={dashboardShell.navigationGroupHeading}
        >
          <span>{label}</span>
          <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0", !expanded && "-rotate-90 rtl:rotate-90")} />
        </button>
      ) : null}
      <div id={id} hidden={!expanded}>
        {children}
      </div>
    </div>
  );
}
