"use client";

import type { ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import { Sheet } from "./overlay";

/** A side panel that is open because of the page address. Closing it goes to the address without it. */
export function RouteSheet({
  title,
  description,
  closeHref,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Sheet
      open
      title={title}
      description={description}
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
    >
      {children}
    </Sheet>
  );
}
