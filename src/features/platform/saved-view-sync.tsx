"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { syncSavedViews } from "./saved-view-sync-actions";
import { syncQuery, type SavedViewArea, type SyncView } from "./saved-view-sync-model";

export function SavedViewSync({ area, query, locale }: { area: SavedViewArea; query: string; locale: string }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof syncSavedViews>>>();
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, begin] = useTransition();
  useEffect(() => {
    let current = true;
    void syncSavedViews(area).then(
      (value) => {
        if (current) setResult(value);
      },
      () => {
        if (current) setResult({ state: "error" });
      },
    );
    return () => {
      current = false;
    };
  }, [area]);

  const c =
    locale === "ar"
      ? {
          title: "عروض محفوظة عبر أجهزتك",
          local: "المزامنة غير مُعدّة. يمكنك الحفظ في هذا المتصفح فقط.",
          load: "جارٍ التحقق من المزامنة…",
          issue: "تعذّرت المزامنة. تحديث الصفحة لإعادة المحاولة.",
          hint: "تتم مزامنة الفلاتر المدعومة فقط، بدون نص البحث.",
          name: "اسم العرض المتزامن",
          save: "حفظ عبر الأجهزة",
          remove: "حذف",
          conflict: "تغيّرت العروض على جهاز آخر. أعد المحاولة.",
          saved: "تمت مزامنة العروض.",
        }
      : {
          title: "Across devices",
          local: "Sync is not configured. You can still save views in this browser.",
          load: "Checking sync…",
          issue: "Sync is unavailable. Refresh to retry.",
          hint: "Only supported filters sync. Search text stays on this device.",
          name: "Synced view name",
          save: "Save across devices",
          remove: "Remove",
          conflict: "Views changed on another device. Try again.",
          saved: "Views synced.",
        };
  const filters = syncQuery(area, query);
  const data = result?.state === "ready" ? result.data : undefined;
  function mutate(views: SyncView[]) {
    if (!data || pending) return;
    begin(async () => {
      try {
        const next = await syncSavedViews(area, { views, revision: data.revision });
        if (next.state === "conflict") {
          setNotice(c.conflict);
          setResult(await syncSavedViews(area));
        } else if (next.state === "ready") {
          setResult(next);
          setName("");
          setNotice(c.saved);
        } else setNotice(c.issue);
      } catch {
        setNotice(c.issue);
      }
    });
  }
  return (
    <section className="space-y-2 border-t border-border pt-3" aria-label={c.title}>
      <p className="text-sm font-medium">{c.title}</p>
      <p className="text-xs text-muted">
        {data ? c.hint : result?.state === "unconfigured" ? c.local : result ? c.issue : c.load}
      </p>
      {data ? (
        <>
          <ul className="flex flex-wrap gap-2">
            {data.views.map((view, index) => (
              <li key={view.name + index} className="flex items-center gap-1">
                <Dialog.Close asChild>
                  <Link
                    href={"/admin/" + area + "?" + new URLSearchParams(view.filters)}
                    className={buttonClass("outline", "sm")}
                  >
                    {view.name}
                  </Link>
                </Dialog.Close>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => mutate(data.views.filter((_, i) => i !== index))}
                  aria-label={c.remove + " " + view.name}
                >
                  {c.remove}
                </Button>
              </li>
            ))}
          </ul>
          {Object.keys(filters).length > 0 ? (
            <div className="flex max-w-sm items-center gap-2">
              <Input
                maxLength={40}
                aria-label={c.name}
                placeholder={c.name}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!name.trim() || pending}
                onClick={() =>
                  mutate(
                    [{ name: name.trim(), filters }, ...data.views.filter((entry) => entry.name !== name.trim())].slice(
                      0,
                      5,
                    ),
                  )
                }
              >
                {c.save}
              </Button>
            </div>
          ) : null}
          <p role="status" className="text-xs text-muted">
            {notice}
          </p>
        </>
      ) : null}
    </section>
  );
}
