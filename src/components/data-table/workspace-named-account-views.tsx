"use client";

import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/overlay";
import { NamedAccountPreferenceControls } from "@/components/shared/named-account-preference-controls";
import { manageNamedAccountView } from "./workspace-named-account-view-action";
import type { WorkspaceListView } from "./workspace-list-view-model";

export function WorkspaceNamedAccountViews({
  scope,
  current,
  onApply,
  onClose,
}: {
  scope: string;
  current: WorkspaceListView;
  onApply: (view: WorkspaceListView) => void;
  onClose: () => void;
}) {
  const t = useTranslations("workspaceNamedAccountViews");
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("title")}
      description={t("description")}
    >
      <NamedAccountPreferenceControls
        key={scope}
        namespace="workspaceNamedAccountViews"
        scope={scope}
        current={current}
        manage={manageNamedAccountView}
        onApply={onApply}
        onLoaded={onClose}
      />
    </Modal>
  );
}
