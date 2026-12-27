"use client";

import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { SortablePreferenceList, SortablePreferenceRow } from "@/components/ui/sortable-preference-list";
import { moveRecordColumn } from "@/components/data-table/record-column-visibility-model";
import type { NavGroup } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { navigationOrderKey, orderNavigation, readNavigationOrder } from "./workspace-navigation-order";
import { favoriteLimit, readFavorites, updateFavorites, reorderWorkspaceFavorites } from "./workspace-favorites-model";
const changeEvent = "ajix-workspace-favorites-event";
const serverSnapshot = () => "";
const subscribe = (listener: () => void) => {
  window.addEventListener("storage", listener);
  window.addEventListener(changeEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changeEvent, listener);
  };
};
export function useWorkspaceFavorites(scope: string | undefined, nav: NavGroup[]) {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return scope ? (localStorage.getItem(scope) ?? "") : "";
      } catch {
        return "";
      }
    },
    serverSnapshot,
  );
  const items = readFavorites(raw, nav);
  function save(key: string, checked: boolean) {
    if (!scope) return false;
    try {
      const latest = readFavorites(localStorage.getItem(scope) ?? "", nav);
      const next = updateFavorites(nav, latest, key, checked);
      if (checked && !next.includes(key)) return false;
      localStorage.setItem(scope, JSON.stringify(next));
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch {
      return false;
    }
  }
  function saveOrder(next: string[]) {
    if (!scope) return false;
    try {
      const latest = readFavorites(localStorage.getItem(scope) ?? "", nav);
      if (JSON.stringify(latest) !== JSON.stringify(items)) return false;
      const checked = reorderWorkspaceFavorites(nav, latest, next);
      if (!checked) return false;
      localStorage.setItem(scope, JSON.stringify(checked));
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch {
      return false;
    }
  }
  return { items, save, saveOrder };
}

export function useNavigationOrder(scope: string | undefined, nav: NavGroup[]) {
  const key = scope ? navigationOrderKey(scope) : "";
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return key ? (localStorage.getItem(key) ?? "") : "";
      } catch {
        return "";
      }
    },
    serverSnapshot,
  );
  function save(next: string[]) {
    if (!key) return false;
    try {
      localStorage.setItem(key, JSON.stringify(readNavigationOrder(JSON.stringify(next), nav)));
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch {
      return false;
    }
  }
  return { nav: raw ? orderNavigation(nav, raw) : nav, save };
}

export function WorkspaceFavoritePicker({
  nav,
  collapsed,
  items,
  save,
  saveOrder,
  saveSections,
}: {
  nav: NavGroup[];
  collapsed: boolean;
  items: string[];
  save: (item: string, checked: boolean) => boolean;
  saveOrder: (next: string[]) => boolean;
  saveSections: (next: string[]) => boolean;
}) {
  const ar = useLocale() === "ar";
  const t = useTranslations("nav");
  const tf = useTranslations("favoriteReorder");
  const tc = useTranslations("common");
  const labels = new Map(nav.flatMap((group) => group.items.map((item) => [item.key, t(item.labelKey)])));
  const sections = nav.map((group) => group.key);
  const sectionLabels = new Map(nav.map((group) => [group.key, t(group.labelKey)]));
  const [failed, setFailed] = useState(false);
  const [moved, setMoved] = useState("");
  const title = ar ? "إدارة المفضلة" : "Manage favorites";
  return (
    <Popover
      label={title}
      className="max-h-[min(75dvh,var(--radix-popover-content-available-height))] w-60 max-w-[calc(100vw-1.5rem)] overflow-y-auto"
      trigger={
        <Button
          type="button"
          aria-label={title}
          title={title}
          variant="ghost"
          size={collapsed ? "icon-sm" : "sm"}
          className={cn("min-h-10 lg:min-h-8", collapsed ? "mx-auto flex" : "w-full justify-start")}
        >
          <Star aria-hidden className={cn("size-4", items.length > 0 && "fill-current text-primary")} />
          {!collapsed && title}
        </Button>
      }
    >
      <fieldset dir={ar ? "rtl" : "ltr"}>
        <legend className="text-sm font-semibold">{title}</legend>
        <p className="my-2 text-xs text-muted">
          {ar
            ? "ثبّت حتى خمس وحدات متاحة لك في هذا المتصفح فقط."
            : "Pin up to five modules you can access, in this browser only."}
        </p>
        <div className="max-h-[min(40vh,18rem)] overflow-y-auto">
          {nav
            .flatMap((group) => group.items)
            .map((item) => {
              const checked = items.includes(item.key);
              return (
                <label key={item.key} className="flex min-h-10 items-center gap-2 px-1 text-sm">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!checked && items.length >= favoriteLimit}
                    className="size-4 shrink-0 accent-primary"
                    onChange={(event) => setFailed(!save(item.key, event.target.checked))}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t(item.labelKey)}</span>
                </label>
              );
            })}
        </div>
        {items.length > 1 ? (
          <fieldset className="mt-3 border-t border-border pt-2">
            <legend className="text-xs font-medium">{tf("title")}</legend>
            <SortablePreferenceList items={items} labels={labels} onOrder={(next) => setFailed(!saveOrder(next))}>
              {items.map((key, index) => (
                <SortablePreferenceRow key={key} id={key} label={labels.get(key) ?? key}>
                  <span className="min-w-0 flex-1 text-xs break-words">{labels.get(key)}</span>
                  <div className="flex">
                    {([-1, 1] as const).map((offset) => {
                      const Icon = offset === -1 ? ArrowUp : ArrowDown;
                      return (
                        <Button
                          key={offset}
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-disabled={index + offset < 0 || index + offset >= items.length}
                          aria-label={tc(offset === -1 ? "tableMoveUp" : "tableMoveDown", {
                            column: labels.get(key) ?? key,
                          })}
                          onClick={() => {
                            if (index + offset < 0 || index + offset >= items.length) return;
                            const ok = saveOrder(moveRecordColumn(items, key, offset));
                            setFailed(!ok);
                            if (ok)
                              setMoved(tf("moved", { item: labels.get(key) ?? key, position: index + offset + 1 }));
                          }}
                        >
                          <Icon aria-hidden />
                        </Button>
                      );
                    })}
                  </div>
                </SortablePreferenceRow>
              ))}
            </SortablePreferenceList>
            <p aria-live="polite" className="sr-only">
              {moved}
            </p>
          </fieldset>
        ) : null}
        {sections.length > 1 ? (
          <fieldset className="mt-3 border-t border-border pt-2">
            <legend className="text-xs font-medium">{tf("sections")}</legend>
            <SortablePreferenceList
              items={sections}
              labels={sectionLabels}
              onOrder={(next) => setFailed(!saveSections(next))}
            >
              {sections.map((key, index) => (
                <SortablePreferenceRow key={key} id={key} label={sectionLabels.get(key) ?? key}>
                  <span className="min-w-0 flex-1 text-xs break-words">{sectionLabels.get(key)}</span>
                  {([-1, 1] as const).map((offset) => {
                    const Icon = offset === -1 ? ArrowUp : ArrowDown;
                    const blocked = index + offset < 0 || index + offset >= sections.length;
                    return (
                      <Button
                        key={offset}
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-disabled={blocked}
                        aria-label={tc(offset === -1 ? "tableMoveUp" : "tableMoveDown", {
                          column: sectionLabels.get(key) ?? key,
                        })}
                        onClick={() => {
                          if (blocked) return;
                          const ok = saveSections(moveRecordColumn(sections, key, offset));
                          setFailed(!ok);
                          if (ok)
                            setMoved(
                              tf("moved", { item: sectionLabels.get(key) ?? key, position: index + offset + 1 }),
                            );
                        }}
                      >
                        <Icon aria-hidden />
                      </Button>
                    );
                  })}
                </SortablePreferenceRow>
              ))}
            </SortablePreferenceList>
            <p aria-live="polite" className="sr-only">
              {moved}
            </p>
          </fieldset>
        ) : null}
        {failed ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {ar ? "تعذر تحديث المفضلة في هذا المتصفح." : "Could not update browser favorites."}
          </p>
        ) : null}
      </fieldset>
    </Popover>
  );
}
