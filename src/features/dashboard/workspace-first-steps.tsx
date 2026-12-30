import { ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";

/** For a workspace without records yet: what to do first, instead of a page of zeros. */
export function WorkspaceFirstSteps({
  steps,
  title,
  body,
}: {
  steps: { href: string; text: string; hint: string }[];
  title: string;
  body: string;
}) {
  return (
    <Card className="my-4 p-5" data-first-message="start">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted">{body}</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.href}>
            <Link
              href={step.href}
              className="flex h-full items-start gap-3 rounded-xl border border-border bg-surface p-4 hover:border-border-strong hover:bg-surface-muted/50"
            >
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-foreground"
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{step.text}</span>
                <span className="mt-0.5 block text-13 text-muted">{step.hint}</span>
              </span>
              <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
