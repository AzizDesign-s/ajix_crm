"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { normalizeSidebarWidth } from "@/components/layouts/sidebar-width-model";

type UiState = {
  sidebarCollapsed: boolean;
  sidebarWidth: number | null;
  setSidebarWidth: (width: number | null) => void;
  toggleSidebar: () => void;
  printableShortcuts: boolean;
  setPrintableShortcuts: (enabled: boolean) => void;
  commandOpen: boolean;
  shortcutHelp: boolean;
  openShortcutHelp: () => void;
  setCommandOpen: (open: boolean) => void;
};

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      sidebarWidth: null,
      setSidebarWidth: (width) => set({ sidebarWidth: normalizeSidebarWidth(width) }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      printableShortcuts: false,
      setPrintableShortcuts: (enabled) => set({ printableShortcuts: enabled }),
      commandOpen: false,
      shortcutHelp: false,
      openShortcutHelp: () => set({ commandOpen: true, shortcutHelp: true }),
      setCommandOpen: (open) => set({ commandOpen: open, shortcutHelp: false }),
    }),
    {
      name: "ajix-ui",
      partialize: (s) => ({
        sidebarCollapsed: s.sidebarCollapsed,
        sidebarWidth: s.sidebarWidth,
        printableShortcuts: s.printableShortcuts,
      }),
    },
  ),
);
