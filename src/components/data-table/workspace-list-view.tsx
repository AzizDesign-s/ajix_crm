"use client";

import { Bookmark } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, Modal } from "@/components/ui/overlay";
import {
  applyWorkspaceListView,
  captureWorkspaceListView,
  readWorkspaceListView,
  workspaceListViewKey,
  type WorkspaceListEntity,
  type WorkspaceListView,
} from "./workspace-list-view-model";
import { applyStoredColumns, useStoredRecordLayout } from "./record-column-visibility";
import { manageWorkspacePresets } from "./workspace-preset-action";
import { WorkspacePresetChoices } from "./workspace-preset-choices";
import { pinnedPresets, shouldOpenDefault, type PresetList } from "./workspace-preset-model";

import { WorkspaceNamedAccountViews } from "./workspace-named-account-views";
import { WorkspaceNamedViews } from "./workspace-named-views";
import { syncWorkspaceListView } from "./workspace-list-view-action";

const CHANGE = "ajix:workspace-list-view-change";

function storedColumns(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE, listener);
  };
}

export function WorkspaceListSavedView({
  entity,
  scope,
  sort,
  direction,
}: {
  entity: WorkspaceListEntity;
  scope: string;
  sort?: string;
  direction?: "asc" | "desc";
}) {
  const dir = useLocale() === "ar" ? "rtl" : "ltr";
  const t = useTranslations("workspaceListSavedView");
  const named = useTranslations("workspaceNamedAccountViews");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const key = workspaceListViewKey(scope);
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const view = readWorkspaceListView(entity, raw);
  const layout = useStoredRecordLayout(scope);
  const current = captureWorkspaceListView(entity, params, sort, direction, storedColumns(layout));
  const [pending, startTransition] = useTransition();
  const [namedOpen, setNamedOpen] = useState(false);
  const [accountNamedOpen, setAccountNamedOpen] = useState(false);
  const presetCopy = useTranslations("workspacePresets");
  const [presets, setPresets] = useState<PresetList | null>(null);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const pinned = pinnedPresets(presets);
  const opened = useRef(false);
  useEffect(() => {
    // Runs once per visit to the list, so clearing filters afterwards does not bring the default back.
    if (opened.current) return;
    opened.current = true;
    const location = window.location.pathname + window.location.search;
    const same = () => location === window.location.pathname + window.location.search;
    void (async () => {
      const listed = await manageWorkspacePresets(entity, scope, { op: "list" });
      if (listed.status !== "ok" || !listed.list) return;
      setPresets(listed.list);
      if (!shouldOpenDefault(listed.list, window.location.search) || !same()) return;
      const saved = await manageWorkspacePresets(entity, scope, { op: "load_default" });
      if (saved.status !== "ok" || !saved.view || !same()) return;
      const view = saved.view as WorkspaceListView;
      if (view.columns) applyStoredColumns(scope, view.columns);
      const next = applyWorkspaceListView(entity, new URLSearchParams(), view);
      router.replace(`${window.location.pathname}?${next}`);
    })().catch(() => {
      // Presets are optional; the list itself still works without them.
    });
  }, [entity, router, scope]);

  function write(remove = false) {
    try {
      if (remove) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(current));
      window.dispatchEvent(new Event(CHANGE));
      toast.success(t(remove ? "cleared" : "saved"));
    } catch {
      toast.error(t("unavailable"));
    }
  }

  function openPreset(id: string) {
    startTransition(async () => {
      const result = await manageWorkspacePresets(entity, scope, { op: "load", id }).catch(() => null);
      if (result?.status === "ok" && result.view) apply(result.view as WorkspaceListView);
      else toast.error(presetCopy("failure.unavailable"));
    });
  }

  function apply(saved: NonNullable<typeof view>) {
    if (saved.columns) applyStoredColumns(scope, saved.columns);
    const next = applyWorkspaceListView(entity, new URLSearchParams(params.toString()), saved);
    router.push(`${pathname}?${next}`);
  }

  function sync(operation: "save" | "read" | "clear") {
    const locationOnRequest = window.location.pathname + window.location.search;
    startTransition(async () => {
      try {
        const result = await syncWorkspaceListView(
          scope,
          operation,
          operation === "save" ? JSON.stringify(current) : undefined,
        );
        if (!result.ok) {
          toast.error(t("accountUnavailable"));
          return;
        }
        if (operation === "read") {
          if (locationOnRequest !== window.location.pathname + window.location.search) return;
          if (!result.view) {
            toast.info(t("accountMissing"));
            return;
          }
          apply(result.view);
          toast.success(t("accountLoaded"));
          return;
        }
        toast.success(t(operation === "save" ? "accountSaved" : "accountCleared"));
      } catch {
        toast.error(t("accountUnavailable"));
      }
    });
  }

  return (
    <>
      {pinned.map((row) => (
        <Button key={row.id} variant="outline" size="sm" disabled={pending} onClick={() => openPreset(row.id)}>
          <bdi className="max-w-40 truncate">{row.name}</bdi>
        </Button>
      ))}
      <DropdownMenu
        align="end"
        dir={dir}
        trigger={
          <Button variant="outline" size="sm">
            <Bookmark aria-hidden />
            {t("title")}
          </Button>
        }
        items={[
          { type: "label", label: t("browser") },
          { label: dir === "rtl" ? "عروض المتصفح المسماة" : "Named browser views", onSelect: () => setNamedOpen(true) },
          { label: t(view ? "update" : "save"), onSelect: () => write() },
          {
            label: t("apply"),
            disabled: !view,
            onSelect: () => {
              if (!view) return;
              apply(view);
            },
          },
          { label: t("clear"), disabled: !view, onSelect: () => write(true) },
          { type: "separator" },
          { type: "label", label: t("account") },
          { label: presetCopy("menu"), onSelect: () => setPresetsOpen(true) },
          { label: named("menu"), onSelect: () => setAccountNamedOpen(true) },
          { label: t("accountSave"), disabled: pending, onSelect: () => sync("save") },
          { label: t("accountLoad"), disabled: pending, onSelect: () => sync("read") },
          { label: t("accountClear"), disabled: pending, onSelect: () => sync("clear") },
        ]}
      />
      <Modal
        open={presetsOpen}
        onOpenChange={setPresetsOpen}
        title={presetCopy("menu")}
        description={presetCopy("listDescription")}
        size="lg"
      >
        {presetsOpen ? (
          <WorkspacePresetChoices
            kind={entity}
            scope={scope}
            onChange={setPresets}
            onLoad={(saved) => {
              setPresetsOpen(false);
              apply(saved as WorkspaceListView);
            }}
          />
        ) : null}
      </Modal>
      {accountNamedOpen ? (
        <WorkspaceNamedAccountViews
          key={scope}
          scope={scope}
          current={current}
          onApply={apply}
          onClose={() => setAccountNamedOpen(false)}
        />
      ) : null}
      {namedOpen ? (
        <WorkspaceNamedViews
          key={scope}
          entity={entity}
          scope={scope}
          current={current}
          onApply={apply}
          onClose={() => setNamedOpen(false)}
        />
      ) : null}
    </>
  );
}
