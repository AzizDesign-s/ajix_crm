"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { formatBytes } from "@/lib/utils";
import { formatMonthlyForecastAmount } from "@/features/reports/monthly-target-forecast-model";
import {
  selectedWorkspaceOffer,
  type WorkspaceOfferComparison,
  type WorkspaceOfferVersion,
} from "./workspace-package-offer-model";

export function WorkspacePackageOfferComparison({ data, locale }: { data: WorkspaceOfferComparison; locale: string }) {
  const t = useTranslations("workspaceOfferComparison");
  const nav = useTranslations("nav");
  const [selected, setSelected] = useState("");
  const offer = selectedWorkspaceOffer(data, selected);
  const number = new Intl.NumberFormat(locale);
  const amount = (value: string | null, currency: string) =>
    value === null ? t("notSpecified") : formatMonthlyForecastAmount(value, currency, locale);
  const details = (plan: WorkspaceOfferVersion, label: string) => (
    <section className="min-w-0 space-y-3 rounded-lg border border-border p-3">
      <p className="text-xs font-medium text-muted">{label}</p>
      <h4 className="text-sm font-semibold break-words">
        {plan.name} · {t("version", { version: plan.version })}
      </h4>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {[
          [t("monthly"), amount(plan.monthly_price, plan.currency)],
          [t("annual"), amount(plan.annual_price, plan.currency)],
          [t("users"), plan.user_limit === null ? t("notSpecified") : number.format(plan.user_limit)],
          [
            t("storage"),
            plan.storage_limit_mb === null ? t("notSpecified") : formatBytes(plan.storage_limit_mb * 1048576),
          ],
          [t("trial"), t("days", { days: plan.trial_days })],
        ].map(([title, value]) => (
          <div key={title}>
            <dt className="text-xs text-muted">{title}</dt>
            <dd className="mt-1 break-words">
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      {(["included", "optional"] as const).map((inclusion) => (
        <div key={inclusion} className="space-y-1">
          <p className="text-xs text-muted">{t(inclusion)}</p>
          <div className="flex flex-wrap gap-1">
            {plan.modules.some((m) => m.inclusion === inclusion) ? (
              plan.modules
                .filter((m) => m.inclusion === inclusion)
                .map((m) => <Badge key={m.key}>{nav.has(m.key) ? nav(m.key) : m.key}</Badge>)
            ) : (
              <span className="text-xs text-muted">{t("none")}</span>
            )}
          </div>
        </div>
      ))}
    </section>
  );
  if (!data.current || !offer) return <p className="text-sm text-muted">{t("unavailable")}</p>;
  return (
    <div className="space-y-3 rounded-lg bg-surface-muted p-3">
      <h3 className="font-semibold">{t("title")}</h3>
      <p className="text-xs text-muted">{t("hint")}</p>
      <label className="block max-w-lg space-y-1 text-sm">
        <span>{t("select")}</span>
        <Select
          value={offer.id}
          onChange={(e) => setSelected(e.target.value)}
          options={data.offers.map((item) => ({
            value: item.id,
            label: item.name + " · " + t("version", { version: item.version }),
          }))}
        />
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        {details(data.current, t("current"))}
        {details(offer, t("alternative"))}
      </div>
    </div>
  );
}
