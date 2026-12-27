"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/overlay";
import { useAction } from "@/hooks/use-action";
import { Link } from "@/i18n/navigation";
import { changeAccessReview } from "./access-review-action";
import { reviewIntervals, undecided, type AccessReviewState } from "./access-review-model";

export function StartAccessReview({ org }: { org: string }) {
  const t = useTranslations("accessReview");
  const { run, pending } = useAction();
  return (
    <Button size="sm" loading={pending} onClick={() => void run(() => changeAccessReview({ org, operation: "start" }))}>
      {t("start")}
    </Button>
  );
}

export function OpenAccessReview({ org, review }: { org: string; review: NonNullable<AccessReviewState["open"]> }) {
  const t = useTranslations("accessReview");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [days, setDays] = useState<(typeof reviewIntervals)[number]>(90);
  const left = undecided(review);
  const decide = (membership: string, decision: "keep" | "change") =>
    void run(() => changeAccessReview({ org, operation: "decide", review: review.id, membership, decision }));
  return (
    <div className="space-y-3">
      <p role="status" className="text-sm">
        {t("remaining", { count: left })}
      </p>
      <ul className="divide-y divide-border">
        {review.items.map((item) => (
          <li key={item.membership} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <div className="min-w-0 space-y-1">
              <Link href={`/app/team/${item.membership}`} className="font-medium hover:underline">
                <bdi>{item.name}</bdi>
              </Link>
              <p className="text-xs text-muted">
                {item.active ? (item.current_role ?? item.role) : t("left")}
                {item.active && item.current_role && item.current_role !== item.role
                  ? " · " + t("roleAtStart", { role: item.role })
                  : ""}
              </p>
              {item.decision ? (
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <Badge tone={item.decision === "keep" ? "green" : "amber"}>{t(item.decision)}</Badge>
                  {item.decided_by ? t("by", { name: item.decided_by }) : null}
                </p>
              ) : null}
            </div>
            {item.active ? (
              <div className="flex gap-2">
                {(["keep", "change"] as const).map((decision) => (
                  <Button
                    key={decision}
                    size="sm"
                    variant={item.decision === decision ? "primary" : "outline"}
                    aria-pressed={item.decision === decision}
                    aria-label={`${t(decision)}: ${item.name}`}
                    disabled={pending}
                    onClick={() => decide(item.membership, decision)}
                  >
                    {t(decision)}
                  </Button>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t("changeHint")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block">{t("nextReview")}</span>
          <select
            className="rounded-md border border-border-strong bg-surface p-2"
            value={days}
            onChange={(event) => setDays(Number(event.target.value) as typeof days)}
          >
            {reviewIntervals.map((value) => (
              <option key={value} value={value}>
                {t("days", { count: value })}
              </option>
            ))}
          </select>
        </label>
        <ConfirmDialog
          title={t("completeTitle")}
          body={t("completeBody")}
          confirmLabel={t("complete")}
          cancelLabel={tc("cancel")}
          trigger={
            <Button size="sm" disabled={pending || left > 0}>
              {t("complete")}
            </Button>
          }
          onConfirm={() => run(() => changeAccessReview({ org, operation: "complete", review: review.id, days }))}
        />
      </div>
    </div>
  );
}
