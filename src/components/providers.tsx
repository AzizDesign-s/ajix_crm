"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlay";

export function Providers({ children, nonce, dir }: { children: ReactNode; nonce?: string; dir: "ltr" | "rtl" }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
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
    </ThemeProvider>
  );
}
