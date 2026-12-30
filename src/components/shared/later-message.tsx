"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const changed = "ajix.later";
const WEEK = 7 * 24 * 60 * 60 * 1000;
const subscribe = (listener: () => void) => {
  window.addEventListener(changed, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changed, listener);
    window.removeEventListener("storage", listener);
  };
};

/** A message with one action that can wait. "Later" puts it away for a week in this browser. */
export function LaterMessage({
  storageKey,
  later,
  label,
  children,
}: {
  storageKey: string;
  later: string;
  label: string;
  children: ReactNode;
}) {
  const until = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(storageKey) ?? "";
      } catch {
        return "";
      }
    },
    () => "",
  );
  const waiting = useSyncExternalStore(
    subscribe,
    () => Number(until) > Date.now(),
    () => false,
  );
  if (waiting) return null;
  return (
    <Card
      className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
      role="region"
      aria-label={label}
      data-first-message="security"
    >
      {children}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          try {
            localStorage.setItem(storageKey, String(Date.now() + WEEK));
          } catch {
            // Without storage the message simply returns on the next visit.
          }
          window.dispatchEvent(new Event(changed));
        }}
      >
        {later}
      </Button>
    </Card>
  );
}
