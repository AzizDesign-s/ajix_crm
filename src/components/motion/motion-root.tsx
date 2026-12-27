"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { useSyncExternalStore, type ReactNode } from "react";

const features = () => import("./motion-features").then((module) => module.default);

const subscribe = (listener: () => void) => {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ajix-motion"] });
  return () => observer.disconnect();
};

/** Loads the animation engine after the page is usable, and obeys both the device setting and the personal one. */
export function MotionRoot({ children }: { children: ReactNode }) {
  const reduce = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.ajixMotion === "reduce",
    () => false,
  );
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion={reduce ? "always" : "user"}>{children}</MotionConfig>
    </LazyMotion>
  );
}
