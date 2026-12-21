"use client";

import { AppearancePreferencesSync } from "@/components/appearance-preferences-runtime";
import { ThemeRuntime } from "@/components/theme-runtime";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlay";

export function Providers({ children, dir }: { children: ReactNode; dir: "ltr" | "rtl" }) {
  return (
    <>
      <AppearancePreferencesSync />
      <ThemeRuntime />
      <TooltipProvider>
        {children}
        <Toaster
          position={dir === "rtl" ? "bottom-left" : "bottom-right"}
          richColors
          closeButton
          dir={dir}
          toastOptions={{ duration: 4000 }}
        />
      </TooltipProvider>
    </>
  );
}
