"use client";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toggleFavorite } from "@/features/shell/actions";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/utils";

export function RecordFavoriteButton({ kind, id, initial }: { kind: string; id: string; initial: boolean }) {
  const t = useTranslations("nav");
  const { run, pending } = useAction();
  const [favorite, setFavorite] = useState(initial);
  return (
    <Button
      variant="outline"
      size="icon"
      aria-pressed={favorite}
      aria-label={t("favorites")}
      title={t("favorites")}
      disabled={pending}
      onClick={() =>
        void run(() => toggleFavorite(kind, id), {
          onSuccess: (v) => setFavorite(Boolean(v)),
          successMessage: t("favorites"),
        })
      }
    >
      <Star aria-hidden className={cn(favorite && "fill-warning text-warning")} />
    </Button>
  );
}
