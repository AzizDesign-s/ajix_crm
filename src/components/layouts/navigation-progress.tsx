"use client";

import { useTranslations } from "next-intl";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { unsavedNavigationTarget } from "@/components/forms/unsaved-navigation-model";

const SHOW_AFTER_MS = 200;
const GIVE_UP_MS = 20_000;

/**
 * A thin bar while an in-app link waits for the server. Without it a slow connection shows nothing after a tap,
 * most of all on phones, where the menu that held the link closes at once.
 */
export function NavigationProgress() {
  const t = useTranslations("common");
  const pathname = usePathname();
  const page = `${pathname}?${useSearchParams().toString()}`;
  // The page a click left from: once another page is showing, the wait is over.
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    let show: number | undefined;
    let stop: number | undefined;
    const clear = () => {
      window.clearTimeout(show);
      window.clearTimeout(stop);
    };
    // The unsaved-changes guard stops cancelled clicks before they bubble this far.
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link) return;
      const target = unsavedNavigationTarget(window.location.href, link.href, {
        modified: event.ctrlKey || event.metaKey || event.shiftKey || event.altKey,
        target: link.getAttribute("target"),
        download: link.hasAttribute("download"),
        button: event.button,
      });
      if (!target) return;
      clear();
      show = window.setTimeout(() => setLeaving(page), SHOW_AFTER_MS);
      stop = window.setTimeout(() => setLeaving(null), GIVE_UP_MS);
    };
    window.addEventListener("click", click);
    return () => {
      clear();
      // Coming back to this page later must not show the bar again.
      setLeaving(null);
      window.removeEventListener("click", click);
    };
  }, [page]);
  if (leaving !== page) return null;
  return (
    <div role="status" aria-label={t("loading")} className="fixed inset-x-0 top-0 z-50 h-1 bg-primary-soft">
      <div className="h-full w-1/2 animate-pulse bg-primary motion-reduce:animate-none" />
    </div>
  );
}
