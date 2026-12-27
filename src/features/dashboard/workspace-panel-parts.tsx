"use client";

import { Children, createContext, useContext, type ReactNode } from "react";

type Parts = { title?: string; rows?: number; skip?: readonly string[] };
const PartsContext = createContext<Parts>({});

/** Passes one panel's own settings to the pieces the server already drew. */
export function PanelParts({ value, children }: { value: Parts; children: ReactNode }) {
  return <PartsContext.Provider value={value}>{children}</PartsContext.Provider>;
}

export function PanelTitle({ children }: { children: ReactNode }) {
  return <>{useContext(PartsContext).title ?? children}</>;
}

/** Shows the first rows only. The list never loads more because of this setting. */
export function PanelRows({ fallback, children }: { fallback?: number; children: ReactNode }) {
  const limit = useContext(PartsContext).rows ?? fallback;
  return <>{limit ? Children.toArray(children).slice(0, limit) : children}</>;
}

export function PanelCard({ id, children }: { id: string; children: ReactNode }) {
  return useContext(PartsContext).skip?.includes(id) ? null : <>{children}</>;
}
