"use client";

import { Eye } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlay";
import { useRouter } from "@/i18n/navigation";

export function OperationsInspectionSheet({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Sheet
      title={title}
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={label} title={label}>
          <Eye aria-hidden />
        </Button>
      }
    >
      {children}
    </Sheet>
  );
}

export function AnnouncementsComposerSheet({
  title,
  closeHref,
  children,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Sheet
      open
      title={title}
      onOpenChange={(open) => {
        if (!open) router.replace(closeHref, { scroll: false });
      }}
    >
      {children}
    </Sheet>
  );
}
