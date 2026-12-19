"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlay";

export function OptimusFilterDrawer({
  title,
  description,
  count = 0,
  children,
}: {
  title: string;
  description?: string;
  count?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      side="end"
      title={title}
      description={description}
      trigger={
        <Button variant="outline" size="lg">
          <SlidersHorizontal aria-hidden />
          {title}
          {count > 0 ? (
            <span className="rounded-full bg-primary-soft px-1.5 py-0.5 text-xs text-primary">{count}</span>
          ) : null}
        </Button>
      }
    >
      <div className="min-w-0 py-1">{children}</div>
    </Sheet>
  );
}
