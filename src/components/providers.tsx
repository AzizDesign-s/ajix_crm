"use client";

import { AppearancePreferencesSync } from "@/components/appearance-preferences-runtime";
import { MotionRoot } from "@/components/motion/motion-root";
import { ThemeRuntime } from "@/components/theme-runtime";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlay";

export function Providers({ children, dir }: { children: ReactNode; dir: "ltr" | "rtl" }) {
  return (
    <>
      <AppearancePreferencesSync />
      <ThemeRuntime />
      <MotionRoot>
        <TooltipProvider>
          {children}
          <Toaster
            // Forms end with their save button, so a message at the bottom would cover it.
            position="top-center"
            offset={{ top: 96 }}
            mobileOffset={{ top: 92, left: 16, right: 16 }}
            richColors
            closeButton
            dir={dir}
            toastOptions={{ duration: 4000 }}
          />
        </TooltipProvider>
      </MotionRoot>
    </>
  );
}
