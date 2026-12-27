"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { loadWorkspaceBookmarks, type WorkspaceBookmarkSnapshot } from "@/features/shell/actions";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import dashboardShell from "./dashboard-shell.module.css";

const paths = {
  lead: "leads",
  contact: "contacts",
  company: "companies",
  deal: "deals",
  quotation: "quotations",
  product: "products",
  activity: "activities",
} as const;

/** Loaded only when opened, so ordinary navigation makes no extra request. */
export function WorkspaceSidebarRecents({
  workspaceId,
  onNavigate,
}: {
  workspaceId?: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations("sidebarRecents");
  // The phone menu shows this list again while the wide one stays in the page.
  const id = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<WorkspaceBookmarkSnapshot | "loading" | "failed">("loading");
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setState("loading");
    const data = await loadWorkspaceBookmarks().catch(() => null);
    setState(data && (!workspaceId || data.workspaceId === workspaceId) ? data : "failed");
  }
  const rows = typeof state === "string" ? [] : state.recent.slice(0, 5);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => void toggle()}
        className={cn(
          "flex min-h-9 w-full items-center justify-between rounded px-2 py-1 text-start text-2xs font-semibold tracking-wider uppercase focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          dashboardShell.navigationGroupHeading,
        )}
      >
        <span>{t("title")}</span>
        <ChevronDown aria-hidden className={cn("size-3 shrink-0", !open && "-rotate-90 rtl:rotate-90")} />
      </button>
      <div id={id} hidden={!open}>
        {rows.length ? (
          <ul>
            {rows.map((row) => (
              <li key={row.kind + row.id}>
                <Link
                  href={`/app/${paths[row.kind]}/${row.id}`}
                  onClick={onNavigate}
                  className="flex min-h-9 items-center rounded-lg px-2.5 py-1.5 text-sm text-sidebar-foreground hover:bg-surface-muted"
                >
                  <bdi className="min-w-0 truncate">{row.label}</bdi>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="px-2 py-1 text-sm text-muted">
            {t(state === "loading" ? "loading" : state === "failed" ? "failed" : "empty")}
          </p>
        )}
      </div>
    </div>
  );
}
