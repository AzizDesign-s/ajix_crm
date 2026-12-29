"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { signOut } from "@/features/shell/actions";
import { useRouter } from "@/i18n/navigation";

/** Lets someone without an open workspace leave the account and use another one. */
export function SignOutButton({ compact }: { compact?: boolean }) {
  const t = useTranslations("nav");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Button
        className={compact ? undefined : "w-full"}
        variant={compact ? "outline" : "primary"}
        size={compact ? "md" : "lg"}
        loading={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await signOut();
            if (!result.ok) return setError(result.error);
            router.replace("/login");
            router.refresh();
          })
        }
      >
        {t("signOut")}
      </Button>
    </div>
  );
}
