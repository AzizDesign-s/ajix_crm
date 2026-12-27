"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { NamedAccountPreferenceControls } from "@/components/shared/named-account-preference-controls";
import { manageNamedDashboardLayout } from "./workspace-widget-sync-action";
import type { WidgetLayout } from "./workspace-widget-layout";

export function WorkspaceDashboardAccountPresets({
  scope,
  current,
  apply,
}: {
  scope: string;
  current: WidgetLayout;
  apply: (layout: WidgetLayout) => void;
}) {
  const t = useTranslations("workspaceNamedAccountDashboards");
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <fieldset className="mt-2 max-w-64 space-y-2 border-b border-border pb-2">
      <legend className="text-sm font-medium">{t("title")}</legend>
      <Button variant="outline" size="sm" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {t(open ? "hide" : "menu")}
      </Button>
      <div id={id} hidden={!open}>
        {open ? (
          <>
            <p className="mb-2 text-xs text-muted">{t("description")}</p>
            <NamedAccountPreferenceControls
              key={scope}
              namespace="workspaceNamedAccountDashboards"
              scope={scope}
              current={current}
              manage={manageNamedDashboardLayout}
              onApply={apply}
            />
          </>
        ) : null}
      </div>
    </fieldset>
  );
}
