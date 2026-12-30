"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { unsavedNavigationTarget } from "./unsaved-navigation-model";
import { unsavedNavigationEvent, type UnsavedNavigationRequest } from "./unsaved-navigation-request";

type TraverseEvent = Event & { navigationType: string; destination: { key: string; sameDocument: boolean } };
type HistoryNavigation = {
  addEventListener: (type: "navigate", listener: (event: TraverseEvent) => void) => void;
  removeEventListener: (type: "navigate", listener: (event: TraverseEvent) => void) => void;
  traverseTo: (key: string) => unknown;
};

/** Mount only while a form is dirty. Prevents same-tab link navigation and native document unload. */
export function UnsavedNavigationGuard({ pending = false }: { pending?: boolean }) {
  const t = useTranslations("common");
  const tn = useTranslations("unsavedNavigation");
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pendingAction = useRef<(() => void) | null>(null);
  const focus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;
      const href = unsavedNavigationTarget(window.location.href, link.href, {
        modified: event.ctrlKey || event.metaKey || event.shiftKey || event.altKey,
        target: link.getAttribute("target"),
        download: link.hasAttribute("download"),
        button: event.button,
      });
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      focus.current = link;
      pendingAction.current = () => router.push(href);
      setConfirmOpen(true);
    };
    const request = (event: Event) => {
      const proceed = (event as CustomEvent<UnsavedNavigationRequest>).detail?.proceed;
      if (typeof proceed !== "function") return;
      event.preventDefault();
      if (pendingAction.current) return;
      focus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      pendingAction.current = proceed;
      setConfirmOpen(true);
    };
    // Browsers with the Navigation API can hold the Back and Forward buttons; elsewhere the tab's own draft remains.
    const history = (window as { navigation?: HistoryNavigation }).navigation;
    const traverse = (event: TraverseEvent) => {
      if (event.navigationType !== "traverse" || !event.cancelable || event.destination.sameDocument === false) return;
      if (pendingAction.current) return;
      const { key } = event.destination;
      event.preventDefault();
      focus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      pendingAction.current = () => {
        history?.removeEventListener("navigate", traverse);
        history?.traverseTo(key);
      };
      setConfirmOpen(true);
    };
    history?.addEventListener("navigate", traverse);
    window.addEventListener(unsavedNavigationEvent, request);
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => {
      history?.removeEventListener("navigate", traverse);
      window.removeEventListener(unsavedNavigationEvent, request);
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [router]);
  const keep = () => {
    pendingAction.current = null;
    setConfirmOpen(false);
    const previous = focus.current;
    requestAnimationFrame(() => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    });
  };
  return (
    <Modal
      open={confirmOpen}
      onOpenChange={(open) => {
        if (!open) keep();
      }}
      size="sm"
      title={t("unsavedChanges")}
      description={tn("description")}
      footer={
        <>
          <Button variant="outline" onClick={keep}>
            {t("keepEditing")}
          </Button>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              const proceed = pendingAction.current;
              pendingAction.current = null;
              setConfirmOpen(false);
              proceed?.();
            }}
          >
            {t("discardChanges")}
          </Button>
        </>
      }
    >
      {pending ? (
        <p role="status" className="text-sm text-muted">
          {t("saving")}
        </p>
      ) : null}
    </Modal>
  );
}
