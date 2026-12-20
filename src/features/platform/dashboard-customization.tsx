"use client";

import { SlidersHorizontal } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { dashboardSections, preferredDashboardLayout, type DashboardSectionId } from "./dashboard-customization-model";
import { syncDashboardVisibility } from "./dashboard-customization-sync";
type SyncResult = Awaited<ReturnType<typeof syncDashboardVisibility>>;

const Context = createContext<{
  hidden: DashboardSectionId[];
  write: (sections: DashboardSectionId[]) => boolean;
  cloud?: SyncResult;
  saveCloud?: (
    sections: DashboardSectionId[],
  ) => Promise<{ state: "ready" | "conflict" | "error" | "browserOverride"; hidden?: DashboardSectionId[] }>;
}>({ hidden: [], write: () => false });

const storageEvent = "ajix.dashboard.layout.updated";
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(storageEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(storageEvent, listener);
  };
}

export function DashboardLayoutPreferences({ account, children }: { account: string; children: ReactNode }) {
  const key = "ajix.dashboard.personal.v1." + account;
  const [cloud, setCloud] = useState<SyncResult>();
  useEffect(() => {
    let active = true;
    void syncDashboardVisibility().then(
      (result) => {
        if (active) setCloud(result);
      },
      () => {
        if (active) setCloud({ state: "error" });
      },
    );
    return () => {
      active = false;
    };
  }, [account]);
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
  return (
    <Context.Provider
      value={{
        hidden: preferredDashboardLayout(raw, cloud?.state === "ready" ? cloud.data.hidden : undefined),
        cloud,
        saveCloud: async (sections) => {
          if (cloud?.state !== "ready") return { state: "error" };
          const result = await syncDashboardVisibility({ revision: cloud.data.revision, hidden: sections });
          if (result.state === "conflict") {
            const latest = await syncDashboardVisibility();
            setCloud(latest);
            return { state: "conflict", hidden: latest.state === "ready" ? latest.data.hidden : undefined };
          }
          if (result.state !== "ready") return { state: "error" };
          setCloud(result);
          try {
            localStorage.removeItem(key);
            window.dispatchEvent(new Event(storageEvent));
          } catch {
            return { state: "browserOverride" };
          }
          return { state: "ready" };
        },
        write: (sections) => {
          try {
            localStorage.setItem(key, JSON.stringify(sections));
            window.dispatchEvent(new Event(storageEvent));
            return true;
          } catch {
            return false;
          }
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function DashboardOptionalSection({ id, children }: { id: DashboardSectionId; children: ReactNode }) {
  return useContext(Context).hidden.includes(id) ? null : children;
}

export function DashboardCustomizeButton({ locale }: { locale: string }) {
  const { hidden, write, cloud, saveCloud } = useContext(Context);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId(),
    hint = useId();
  const [draft, setDraft] = useState<DashboardSectionId[] | null>(null);
  const selected = draft ?? hidden;
  const [error, setError] = useState("");
  const [pending, begin] = useTransition();
  const c =
    locale === "ar"
      ? {
          customize: "تخصيص",
          title: "تخصيص لوحة القيادة",
          hint: "اختر مكان الحفظ. يتجاوز تخصيص هذا المتصفح العرض المتزامن هنا. تبقى المؤشرات الرئيسية ظاهرة.",
          charts: "المخططات",
          period: "ملخص الفترة المحددة",
          actions: "مركز الإجراءات",
          details: "التجديدات والصحة والنشاط",
          reset: "استعادة الإعداد الافتراضي",
          cancel: "إلغاء",
          apply: "تطبيق في هذا المتصفح",
          sync: "حفظ عبر الأجهزة",
          notConfigured: "المزامنة غير مهيأة. يمكنك تطبيق الإعدادات في هذا المتصفح.",
          cloudError: "تعذّرت المزامنة. يمكنك تطبيق الإعدادات في هذا المتصفح.",
          conflict: "تغيّر العرض على جهاز آخر. راجع آخر الإعدادات قبل الحفظ.",
          browserOverride: "تمت المزامنة، لكن تعذّر إزالة تخصيص هذا المتصفح.",
          failed: "تعذّر حفظ التغييرات في هذا المتصفح.",
        }
      : {
          customize: "Customize",
          title: "Customize dashboard",
          hint: "Choose where to save. A browser-only layout overrides the synced layout on this browser. Key metrics stay visible.",
          charts: "Charts",
          period: "Selected-period summary",
          actions: "Action center",
          details: "Renewals, health, and activity",
          reset: "Restore default",
          cancel: "Cancel",
          apply: "Apply in this browser",
          sync: "Save across devices",
          notConfigured: "Sync is not configured. You can still apply changes in this browser.",
          cloudError: "Sync is unavailable. You can still apply changes in this browser.",
          conflict: "The layout changed on another device. Review the latest choices before saving.",
          browserOverride: "Synced, but this browser's override could not be cleared.",
          failed: "Couldn't save changes in this browser.",
        };
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(null);
          setError("");
          dialog.current?.showModal();
        }}
      >
        <SlidersHorizontal aria-hidden className="size-3.5" /> {c.customize}
      </Button>
      <dialog
        ref={dialog}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        aria-labelledby={title}
        aria-describedby={hint}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,29rem)] overflow-y-auto rounded-xl border border-border bg-surface p-5 text-foreground shadow-lg backdrop:bg-black/45"
      >
        <h2 id={title} className="text-lg font-semibold">
          {c.title}
        </h2>
        <p id={hint} className="mt-1 text-sm text-muted">
          {c.hint}
        </p>
        <form
          className="mt-4 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (write(selected)) dialog.current?.close();
            else setError(c.failed);
          }}
        >
          <fieldset disabled={pending} aria-label={c.title} className="space-y-2">
            {dashboardSections.map((section) => (
              <label
                key={section}
                className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-border px-3 text-sm"
              >
                <input
                  type="checkbox"
                  checked={!selected.includes(section)}
                  onChange={(event) => {
                    setDraft(event.target.checked ? selected.filter((id) => id !== section) : [...selected, section]);
                  }}
                  className="size-4 accent-primary"
                />
                {c[section]}
              </label>
            ))}
          </fieldset>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {cloud?.state === "unconfigured" || cloud?.state === "error" ? (
            <p className="text-xs text-muted">{cloud.state === "unconfigured" ? c.notConfigured : c.cloudError}</p>
          ) : null}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setDraft([])}>
              {c.reset}
            </Button>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => dialog.current?.close()}
              >
                {c.cancel}
              </Button>
              <Button type="submit" size="sm" variant="outline" disabled={pending}>
                {c.apply}
              </Button>
              {saveCloud && cloud?.state === "ready" ? (
                <Button
                  type="button"
                  size="sm"
                  loading={pending}
                  disabled={pending}
                  onClick={() => {
                    setError("");
                    begin(async () => {
                      try {
                        const result = await saveCloud(selected);
                        if (result.state === "ready") dialog.current?.close();
                        else if (result.state === "conflict") {
                          if (result.hidden) setDraft(result.hidden);
                          setError(c.conflict);
                        } else setError(result.state === "browserOverride" ? c.browserOverride : c.cloudError);
                      } catch {
                        setError(c.cloudError);
                      }
                    });
                  }}
                >
                  {c.sync}
                </Button>
              ) : null}
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
