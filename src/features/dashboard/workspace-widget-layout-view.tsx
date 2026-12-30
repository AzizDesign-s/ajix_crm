"use client";

import {
  ArrowDown,
  ArrowUp,
  LayoutGrid,
  Maximize2,
  Minimize2,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Fragment, useId, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { WorkspacePresetChoices } from "@/components/data-table/workspace-preset-choices";
import { Modal, Popover } from "@/components/ui/overlay";
import { Select } from "@/components/ui/select";
import { SortablePreferenceList, SortablePreferenceRow } from "@/components/ui/sortable-preference-list";
import { moveRecordColumn } from "@/components/data-table/record-column-visibility-model";
import { syncWorkspaceDashboard } from "./workspace-widget-sync-action";
import { WorkspaceDashboardPresets } from "./workspace-dashboard-presets";
import { WorkspaceDashboardAccountPresets } from "./workspace-dashboard-account-presets";
import type { ChartPanelData } from "./workspace-chart-panel";
import { WorkspaceConfiguredPanel } from "./workspace-configured-panel";
import type { NumberCard } from "./workspace-number-cards";
import { PanelParts } from "./workspace-panel-parts";
import { WorkspacePlainPanelOptions } from "./workspace-plain-panel-options";
import type { PanelPerson } from "./workspace-panel-model";
import { WorkspacePanelLibrary } from "./workspace-panel-library";
import { arrangePanels } from "./arrange-panels";
import { WorkspacePanelTools } from "./workspace-panel-tools";
import { WorkspacePanelOptions } from "./workspace-panel-options";
import {
  chartTypesFor,
  dashboardWidgetLayout,
  dashboardPreviewCanApply,
  dashboardFocusedWidget,
  isOptionalPanel,
  panelBase,
  starterLayout,
  panelCopyId,
  panelSettings,
  plainPanels,
  type PanelOptions,
  type WidgetLayout,
} from "./workspace-widget-layout";

type Widget = {
  id: string;
  label: string;
  node: ReactNode;
  chart?: ChartPanelData;
  cards?: readonly NumberCard[];
};
type Group = { id: string; className: string; label?: string; widgets: readonly Widget[] };
const event = "ajix-workspace-dashboard-layout";
const fallback = new Map<string, string>();
const serverSnapshot = () => "";
function subscribe(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener(event, change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener(event, change);
  };
}
function read(scope: string) {
  if (fallback.has(scope)) return fallback.get(scope)!;
  try {
    return localStorage.getItem(scope) ?? "";
  } catch {
    return "";
  }
}

/** Number cards share a grid. The contacts and companies panel already lays itself out. */
const hasCardGrid = (id: string) => id.endsWith("-metrics") && id !== "directory-metrics";

export function WorkspaceWidgetLayout({
  scope,
  groups,
  defaultLayout = null,
  starter = false,
  days,
  version,
  people,
  optional,
  canExport,
}: {
  scope: string;
  groups: readonly Group[];
  /** The chosen default, used until this browser has a layout of its own. */
  defaultLayout?: WidgetLayout | null;
  /** Begin with a short dashboard for people who have not chosen a layout. */
  starter?: boolean;
  /** The period chosen for the whole dashboard. */
  days: number;
  /** Changes whenever the page fetched its data again. */
  version: string;
  people: { lead: PanelPerson[]; deal: PanelPerson[] };
  /** Panels that wait in the library until someone adds them. */
  optional: readonly Widget[];
  canExport: boolean;
}) {
  const stored = useSyncExternalStore(subscribe, () => read(scope), serverSnapshot);
  const tp = useTranslations("workspacePresets");
  const [presetsOpen, setPresetsOpen] = useState(false);
  const t = useTranslations("dashboard");
  const ts = useTranslations("dashboardStart");
  const tc = useTranslations("common");
  const tw = useTranslations("dashboardWidth");
  const td = useTranslations("dashboardPreviewEdit");
  const tf = useTranslations("dashboardFocus");
  const focusSelectId = useId();
  const [focus, setFocus] = useState<{ scope: string; id: string } | null>(null);
  const [focusChoice, setFocusChoice] = useState<{ scope: string; id: string } | null>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const previewGeneration = useRef(0);
  const [announcement, setAnnouncement] = useState("");
  const [draft, setDraft] = useState<{ scope: string; base: string; value: WidgetLayout; generation: number } | null>(
    null,
  );
  const [previewStatus, setPreviewStatus] = useState<"conflict" | "temporary" | null>(null);
  const widgets = new Map(
    [...groups.flatMap((group) => group.widgets), ...optional].map((widget) => [widget.id, widget]),
  );
  const canStart = starter && !defaultLayout;
  const raw =
    stored ||
    (defaultLayout
      ? JSON.stringify(defaultLayout)
      : canStart
        ? JSON.stringify(starterLayout([...widgets.values()]))
        : "");
  const permitted = [...widgets.keys()];
  const standard = permitted.filter((id) => !isOptionalPanel(id));
  const tl = useTranslations("panelLibrary");
  const [library, setLibrary] = useState(false);
  const router = useRouter();
  const tpanel = useTranslations("dashboardPanels");
  const [configuring, setConfiguring] = useState<string | null>(null);
  const [resets, setResets] = useState(0);
  const editing = draft?.scope === scope ? draft : null;
  const persistedLayout = dashboardWidgetLayout(raw, permitted);
  const layout = editing ? dashboardWidgetLayout(JSON.stringify(editing.value), permitted) : persistedLayout;
  const dirty = JSON.stringify(layout) !== JSON.stringify(persistedLayout);
  const visible = layout.order.filter((id) => !layout.hidden.includes(id));
  const focused = dashboardFocusedWidget(focus, scope, layout);
  const selectedFocus = focusChoice?.scope === scope && visible.includes(focusChoice.id) ? focusChoice.id : "";
  const closeFocus = () => {
    setFocus(null);
    requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }));
  };
  const wide = layout.wide ?? [];
  const options = layout.options ?? {};
  const labelOf = (id: string) =>
    options[id]?.title ??
    (panelBase(id) === id ? widgets.get(id)!.label : tpanel("copyName", { name: widgets.get(panelBase(id))!.label }));
  const peopleFor = (id: string) => {
    const settings = panelSettings[panelBase(id)];
    return settings ? people[settings.entity] : [];
  };
  const render = (id: string) => {
    const widget = widgets.get(panelBase(id))!;
    const chosen = options[id];
    if (chosen && Object.hasOwn(plainPanels, id))
      return (
        <PanelParts value={chosen}>
          {chosen.title && (plainPanels[id] === "cards" || id === "directory-metrics") ? (
            <h2 className="col-span-full text-sm font-semibold">{chosen.title}</h2>
          ) : null}
          {widget.node}
        </PanelParts>
      );
    if (!widget.chart || (!chosen && panelBase(id) === id && !isOptionalPanel(id))) return widget.node;
    return (
      <WorkspaceConfiguredPanel
        id={id}
        title={labelOf(id)}
        options={chosen}
        base={widget.chart}
        days={days}
        people={peopleFor(id)}
        version={version}
        canExport={canExport}
      />
    );
  };
  const original =
    !layout.hidden.length &&
    !wide.length &&
    !layout.options &&
    layout.order.every((id, index) => standard[index] === id);
  function persist(next: string) {
    try {
      if (next) localStorage.setItem(scope, next);
      else localStorage.removeItem(scope);
      fallback.delete(scope);
      window.dispatchEvent(new Event(event));
      return true;
    } catch {
      fallback.set(scope, next);
    }
    window.dispatchEvent(new Event(event));
    return false;
  }
  const save = (order: string[], hidden: string[], nextWide = wide, nextOptions = options) =>
    setDraft((current) =>
      current?.scope === scope
        ? {
            ...current,
            value: dashboardWidgetLayout(
              JSON.stringify({ order, hidden, wide: nextWide, options: nextOptions }),
              permitted,
            ),
          }
        : current,
    );
  function openPreview(next: boolean) {
    previewGeneration.current += 1;
    setPreviewStatus(null);
    setAnnouncement("");
    setDraft(next ? { scope, base: stored, value: persistedLayout, generation: previewGeneration.current } : null);
  }
  function applyPreview() {
    if (!editing) return;
    if (!dashboardPreviewCanApply(editing, scope, read(scope))) {
      setPreviewStatus("conflict");
      return;
    }
    previewGeneration.current += 1;
    const ok = persist(JSON.stringify(layout));
    setDraft(null);
    setPreviewStatus(ok ? null : "temporary");
  }
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<{
    scope: string;
    text: "tableCloudSaved" | "tableCloudLoaded" | "tableCloudCleared" | "tableCloudNone" | "tableCloudError";
  }>();
  function sync(op: "save" | "read" | "clear") {
    const generation = previewGeneration.current;
    const report = (text: NonNullable<typeof status>["text"]) => setStatus({ scope, text });
    startTransition(async () => {
      try {
        const result = await syncWorkspaceDashboard(scope, op, op === "save" ? persistedLayout : undefined);
        if (!result.ok) return report("tableCloudError");
        if (op === "save") return report("tableCloudSaved");
        if (op === "clear") return report("tableCloudCleared");
        if (generation !== previewGeneration.current) return;
        if (!result.layout) return report("tableCloudNone");
        save(result.layout.order, result.layout.hidden, result.layout.wide ?? [], result.layout.options ?? {});
        report("tableCloudLoaded");
      } catch {
        report("tableCloudError");
      }
    });
  }
  if (!permitted.length) return null;
  if (focused && !editing) {
    const focusedLabel = labelOf(focused);
    return (
      <section className="min-w-0 space-y-3" aria-label={tf("expanded", { widget: focusedLabel })}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium" role="status">
            {tf("expanded", { widget: focusedLabel })}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {widgets.get(focused)?.chart && !options[focused] && !isOptionalPanel(focused) ? (
              <WorkspacePanelTools
                id={focused}
                title={focusedLabel}
                days={days}
                canExport={canExport}
                onRefresh={() => router.refresh()}
              />
            ) : null}
            <Button ref={closeButton} variant="outline" size="sm" onClick={closeFocus}>
              <Minimize2 aria-hidden />
              {tf("back")}
            </Button>
          </div>
        </div>
        <div className={hasCardGrid(focused) ? "grid min-w-0 grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" : "min-w-0"}>
          {render(focused)}
        </div>
      </section>
    );
  }
  return (
    <>
      <div className="mb-4 flex scrollbar-thin items-center gap-2 max-sm:overflow-x-auto max-sm:pb-1 sm:flex-wrap sm:justify-end max-sm:[&>*]:shrink-0">
        {!editing && visible.length ? (
          <form
            className="flex items-center gap-2 sm:max-w-full sm:flex-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedFocus) return;
              setFocus({ scope, id: selectedFocus });
              requestAnimationFrame(() => closeButton.current?.focus({ preventScroll: true }));
            }}
          >
            <label className="sr-only" htmlFor={focusSelectId}>
              {tf("choose")}
            </label>
            <Select
              id={focusSelectId}
              className="max-w-full min-w-0 sm:max-w-56"
              placeholder={tf("choose")}
              value={selectedFocus}
              options={visible.map((id) => ({ value: id, label: labelOf(id) }))}
              onChange={(e) => setFocusChoice({ scope, id: e.target.value })}
            />
            <Button ref={expandButton} type="submit" size="sm" variant="outline" disabled={!selectedFocus}>
              <Maximize2 aria-hidden />
              {tf("expand")}
            </Button>
          </form>
        ) : null}
        {!editing && canStart && (!stored || original) ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => persist(stored ? "" : JSON.stringify({ order: standard, hidden: [] }))}
          >
            {ts(stored ? "showFew" : "showAll")}
          </Button>
        ) : null}
        {!editing ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setPresetsOpen(true)}>
            {tp("dashboardMenu")}
          </Button>
        ) : null}
        <Modal
          open={presetsOpen}
          onOpenChange={setPresetsOpen}
          title={tp("dashboardMenu")}
          description={tp("dashboardDescription")}
          size="lg"
        >
          {presetsOpen ? (
            <WorkspacePresetChoices
              kind="dashboard"
              scope={scope}
              onLoad={(saved) => {
                const ok = persist(JSON.stringify(dashboardWidgetLayout(JSON.stringify(saved), permitted)));
                setPreviewStatus(ok ? null : "temporary");
                setPresetsOpen(false);
              }}
            />
          ) : null}
        </Modal>
        <Popover
          align="end"
          open={Boolean(editing)}
          onOpenChange={openPreview}
          label={t("customizeWidgets")}
          className="max-h-[min(75dvh,var(--radix-popover-content-available-height))] max-w-[calc(100vw-1rem)] overflow-y-auto"
          trigger={
            <Button variant="outline" size="sm">
              <SlidersHorizontal aria-hidden />
              {t("customizeWidgets")}
            </Button>
          }
        >
          <p className="mb-2 max-w-64 text-xs text-muted">{t("widgetDeviceNote")}</p>
          <p className="mb-2 max-w-64 text-xs text-muted">{tw("note")}</p>
          <p className="mb-2 max-w-64 text-xs text-muted">{td("previewNote")}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mb-2"
            aria-expanded={library}
            onClick={() => setLibrary(!library)}
          >
            <LayoutGrid aria-hidden />
            {tl(library ? "close" : "open")}
          </Button>
          {library ? (
            <div className="mb-2 max-w-80">
              <WorkspacePanelLibrary
                panels={permitted.map((id) => ({
                  id,
                  label: widgets.get(id)!.label,
                  shown: visible.includes(id),
                }))}
                onToggle={(id, shown) => {
                  const placed = layout.order.includes(id);
                  if (shown)
                    save(
                      placed ? layout.order : [...layout.order, id],
                      layout.hidden.filter((item) => item !== id),
                    );
                  else if (isOptionalPanel(id))
                    save(
                      layout.order.filter((item) => item !== id),
                      layout.hidden.filter((item) => item !== id),
                    );
                  else save(layout.order, [...layout.hidden, id]);
                  setAnnouncement(tl(shown ? "added" : "removed", { name: widgets.get(id)!.label }));
                }}
              />
            </div>
          ) : null}
          <fieldset className="max-h-72 space-y-1 overflow-auto">
            <legend className="text-sm font-medium">{t("widgetPanels")}</legend>
            <SortablePreferenceList
              items={layout.order}
              labels={new Map(layout.order.map((id) => [id, labelOf(id)]))}
              onOrder={(order) => save(order, layout.hidden)}
            >
              {layout.order.map((id, index) => {
                const label = labelOf(id);
                const copyId = panelCopyId(id);
                return (
                  <Fragment key={id}>
                    <SortablePreferenceRow id={id} label={label}>
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={!layout.hidden.includes(id)}
                          onChange={(e) =>
                            save(
                              layout.order,
                              e.target.checked
                                ? layout.hidden.filter((hidden) => hidden !== id)
                                : [...layout.hidden, id],
                            )
                          }
                        />
                        {label}
                      </label>
                      <div className="flex">
                        {chartTypesFor(id).length || Object.hasOwn(plainPanels, id) ? (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-expanded={configuring === id}
                            aria-label={tpanel("settings", { name: label })}
                            title={tpanel("settings", { name: label })}
                            onClick={() => setConfiguring(configuring === id ? null : id)}
                          >
                            <Settings2 aria-hidden />
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={label + " — " + tw("width")}
                          aria-pressed={wide.includes(id)}
                          title={wide.includes(id) ? tw("standard") : tw("wide")}
                          onClick={() =>
                            save(
                              layout.order,
                              layout.hidden,
                              wide.includes(id) ? wide.filter((key) => key !== id) : [...wide, id],
                            )
                          }
                        >
                          {wide.includes(id) ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
                        </Button>
                        {([-1, 1] as const).map((offset) => {
                          const disabled = index + offset < 0 || index + offset >= layout.order.length;
                          const Icon = offset === -1 ? ArrowUp : ArrowDown;
                          return (
                            <Button
                              key={offset}
                              size="icon-sm"
                              variant="ghost"
                              aria-disabled={disabled}
                              aria-label={tc(offset === -1 ? "tableMoveUp" : "tableMoveDown", { column: label })}
                              onClick={(e) => {
                                if (disabled) return;
                                const button = e.currentTarget;
                                save(moveRecordColumn(layout.order, id, offset), layout.hidden);
                                setAnnouncement(
                                  tc("tableColumnMoved", { column: label, position: index + offset + 1 }),
                                );
                                requestAnimationFrame(() => button.focus({ preventScroll: true }));
                              }}
                            >
                              <Icon aria-hidden />
                            </Button>
                          );
                        })}
                      </div>
                    </SortablePreferenceRow>
                    {configuring === id && Object.hasOwn(plainPanels, id) ? (
                      <WorkspacePlainPanelOptions
                        key={id + resets}
                        id={id}
                        label={label}
                        options={options[id] ?? {}}
                        cards={widgets.get(id)?.cards ?? []}
                        onChange={(next: PanelOptions) =>
                          save(layout.order, layout.hidden, wide, { ...options, [id]: next })
                        }
                      />
                    ) : configuring === id ? (
                      <WorkspacePanelOptions
                        key={id + resets}
                        id={id}
                        label={label}
                        options={options[id] ?? {}}
                        people={peopleFor(id)}
                        hasCopy={Boolean(copyId && layout.order.includes(copyId))}
                        onChange={(next: PanelOptions) =>
                          save(layout.order, layout.hidden, wide, { ...options, [id]: next })
                        }
                        onCopy={() => {
                          if (!copyId) return;
                          save(
                            [...layout.order.slice(0, index + 1), copyId, ...layout.order.slice(index + 1)],
                            layout.hidden,
                          );
                          setConfiguring(copyId);
                        }}
                        onRemove={() => {
                          save(
                            layout.order.filter((item) => item !== id),
                            layout.hidden,
                          );
                          setConfiguring(null);
                        }}
                      />
                    ) : null}
                    {configuring === id ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={!options[id] && !wide.includes(id) && !layout.hidden.includes(id)}
                        onClick={() => {
                          const { [id]: _removed, ...rest } = options;
                          save(
                            layout.order,
                            layout.hidden.filter((item) => item !== id),
                            wide.filter((item) => item !== id),
                            rest,
                          );
                          setResets((value) => value + 1);
                          setAnnouncement(tpanel("resetDone", { name: label }));
                        }}
                      >
                        <RotateCcw aria-hidden />
                        {tpanel("reset")}
                      </Button>
                    ) : null}
                  </Fragment>
                );
              })}
            </SortablePreferenceList>
          </fieldset>
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => {
              save(standard, [], [], {});
              setConfiguring(null);
              setAnnouncement("");
            }}
          >
            {tc("reset")}
          </Button>
          <div className="mt-2 flex flex-wrap gap-2 border-t border-border pt-2">
            <Button size="sm" disabled={!dirty || pending} onClick={applyPreview}>
              {td("apply")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => openPreview(false)}>
              {td("cancel")}
            </Button>
          </div>
          {previewStatus === "conflict" ? (
            <p role="alert" className="text-xs text-warning">
              {td("conflict")}
            </p>
          ) : null}
          <WorkspaceDashboardPresets
            key={scope}
            scope={scope}
            permitted={permitted}
            current={layout}
            apply={(preset) => save(preset.order, preset.hidden, preset.wide ?? [], preset.options ?? {})}
          />
          <WorkspaceDashboardAccountPresets
            key={"account:" + scope}
            scope={scope}
            current={layout}
            apply={(preset) => {
              if (previewGeneration.current === editing?.generation)
                save(preset.order, preset.hidden, preset.wide ?? [], preset.options ?? {});
            }}
          />
          <div className="mt-2 space-y-2 border-t border-border pt-2">
            <p className="max-w-64 text-xs text-muted">{tc("tableCloudHelp")}</p>
            <div className="flex max-w-64 flex-wrap gap-1">
              <Button variant="outline" size="sm" disabled={pending || dirty} onClick={() => sync("save")}>
                {tc("tableCloudSave")}
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => sync("read")}>
                {tc("tableCloudLoad")}
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => sync("clear")}>
                {tc("tableCloudClear")}
              </Button>
            </div>
            {status?.scope === scope ? (
              <p role="status" className="text-xs">
                {tc(status.text)}
              </p>
            ) : null}
          </div>
        </Popover>
      </div>
      {previewStatus === "temporary" ? (
        <p role="status" className="text-sm text-warning">
          {td("temporary")}
        </p>
      ) : null}
      {original ? (
        groups
          .filter((group) => group.widgets.length)
          .map((group) => {
            const Wrapper = group.label ? "section" : "div";
            return (
              <Wrapper key={group.id} className={group.className} aria-label={group.label}>
                {group.widgets.map((widget) => (
                  <Fragment key={widget.id}>{widget.node}</Fragment>
                ))}
              </Wrapper>
            );
          })
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          {arrangePanels(
            layout.order.filter((id) => !layout.hidden.includes(id)),
            hasCardGrid,
            (id) => wide.includes(id),
          ).map((block) =>
            block.cards ? (
              // The last row grows to the full width, so cards never leave an empty corner.
              <div key={block.ids.join()} className="flex min-w-0 flex-wrap gap-3 sm:gap-4 lg:col-span-2">
                {block.ids.map((id) => (
                  <div
                    key={id}
                    className="contents *:h-auto! *:min-w-0 *:flex-[1_1_40%] sm:*:flex-[1_1_11rem] [&>h2]:basis-full"
                  >
                    {render(id)}
                  </div>
                ))}
              </div>
            ) : (
              // A grid of one row stretches the panel to the height of its neighbour.
              <div key={block.ids[0]} className={"grid min-w-0 grid-cols-1" + (block.full ? " lg:col-span-2" : "")}>
                {render(block.ids[0]!)}
              </div>
            ),
          )}
          {layout.hidden.length === layout.order.length ? (
            <p className="text-sm text-muted">{t("noWidgetsVisible")}</p>
          ) : null}
        </div>
      )}
    </>
  );
}
