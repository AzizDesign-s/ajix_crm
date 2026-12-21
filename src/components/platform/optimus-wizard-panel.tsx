"use client";

import { Building2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { OptimusCreateFrame, OptimusCreateRail } from "./optimus-create-form";

export function OptimusWizardPanel({
  steps,
  current,
  label,
  title,
  description,
  breadcrumbs,
  actions,
  summary,
  children,
  footer,
}: {
  steps: { title: string; description: string }[];
  current: number;
  label: string;
  title: string;
  description?: string;
  breadcrumbs?: ReactNode;
  actions?: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const previous = useRef(current);
  useEffect(() => {
    if (previous.current !== current) stage.current?.focus();
    previous.current = current;
  }, [current]);
  const aside = (
    <div className="grid gap-4">
      <OptimusCreateRail
        label={label}
        items={steps.map((step, index) => ({
          key: step.title,
          title: step.title,
          description: step.description,
          current: index === current,
          completed: index < current,
        }))}
      />
      {summary}
    </div>
  );
  return (
    <OptimusCreateFrame
      title={title}
      description={description}
      icon={<Building2 />}
      breadcrumbs={breadcrumbs}
      actions={actions}
      footer={footer}
      aside={aside}
    >
      <div
        ref={stage}
        tabIndex={-1}
        role="group"
        aria-label={steps[current]?.title}
        className="grid min-w-0 gap-4 rounded-xl"
      >
        {children}
      </div>
    </OptimusCreateFrame>
  );
}
