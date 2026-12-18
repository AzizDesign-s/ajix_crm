"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/errors";

/** Runs a server action with pending state, toast feedback and router refresh. */
export function useAction() {
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = useCallback(
    <T>(
      fn: () => Promise<ActionResult<T>>,
      options: { onSuccess?: (data: T) => void; refresh?: boolean; successMessage?: string } = {},
    ) =>
      new Promise<boolean>((resolve) => {
        startTransition(async () => {
          try {
            const result = await fn();
            if (result.ok) {
              toast.success(options.successMessage ?? result.message ?? t("saved"));
              options.onSuccess?.(result.data);
              if (options.refresh !== false) router.refresh();
              resolve(true);
            } else {
              toast.error(result.error);
              resolve(false);
            }
          } catch {
            toast.error(t("unknownError"));
            resolve(false);
          }
        });
      }),
    [router, t],
  );

  return { run, pending };
}
