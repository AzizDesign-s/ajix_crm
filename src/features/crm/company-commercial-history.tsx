import "server-only";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { CURRENCIES } from "@/config/site";
import type { WorkspaceContext } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

const dataSchema = z.object({
  won: z
    .array(
      z.object({
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        currency: z.enum(CURRENCIES),
        count: z.number().int().positive(),
        amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
      }),
    )
    .max(60)
    .optional(),
  quotes: z
    .array(
      z.object({
        status: z.enum(["not_sent", "sent", "accepted", "declined", "expired"]),
        count: z.number().int().positive(),
      }),
    )
    .max(5)
    .optional(),
});

// PostgreSQL returns a decimal string; render the whole units as bigint to preserve cents.
function bookedAmount(amount: string, currency: string, locale: string) {
  const [integer, fraction = ""] = amount.split(".");
  const digits = fraction.padEnd(2, "0");
  const precision = digits === "00" ? 0 : 2;
  const currencyFormatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  });
  const localized = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false }).format(
    Number(digits),
  );
  return currencyFormatter
    .formatToParts(BigInt(integer!))
    .map((part) => (part.type === "fraction" ? localized : part.value))
    .join("");
}

export async function CompanyCommercialHistory({
  ctx,
  id,
  locale,
}: {
  ctx: WorkspaceContext;
  id: string;
  locale: string;
}) {
  const [db, t, quote] = await Promise.all([
    createClient(),
    getTranslations("companyCommercialHistory"),
    getTranslations("quotations"),
  ]);
  const { data, error } = await db.rpc("workspace_company_commercial_history", {
    p_org: ctx.organization.id,
    p_company: id,
  });
  if (!error && data === null) return null;
  const model = dataSchema.safeParse(data);
  if (error || !model.success)
    return (
      <Card>
        <CardHeader title={t("title")} />
        <CardBody>
          <p className="text-sm text-danger" role="alert">
            {t("unavailable")}
          </p>
        </CardBody>
      </Card>
    );
  const { won, quotes } = model.data;
  if (!won && !quotes) return null;
  const month = new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" });
  const number = new Intl.NumberFormat(locale);
  return (
    <Card>
      <CardHeader title={t("title")} description={t("period")} />
      <CardBody className="space-y-4">
        {won ? (
          <Disclosure defaultOpen label={t("wonTitle")} className="-mx-2">
            <div className="space-y-2 px-2">
              <p className="text-xs text-muted">{t("wonNote")}</p>
              {won.length ? (
                <ul className="divide-y divide-border">
                  {won.map((row) => (
                    <li key={row.month + row.currency} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                      <span>
                        {month.format(new Date(row.month + "-01T00:00:00Z"))}{" "}
                        <bdi className="text-xs text-muted">{row.currency}</bdi>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <span>{t("dealCount", { count: row.count })}</span>
                        <bdi className="font-semibold tabular-nums">
                          {bookedAmount(row.amount, row.currency, locale === "ar" ? "ar-AE" : "en-AE")}
                        </bdi>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">{t("noWins")}</p>
              )}
            </div>
          </Disclosure>
        ) : null}
        {quotes ? (
          <Disclosure label={t("quoteTitle")} className="-mx-2">
            <div className="space-y-2 px-2">
              <p className="text-xs text-muted">{t("quoteNote")}</p>
              {quotes.length ? (
                <dl className="divide-y divide-border">
                  {quotes.map((row) => (
                    <div key={row.status} className="flex justify-between gap-2 py-2 text-sm">
                      <dt>{quote(`customer.${row.status}`)}</dt>
                      <dd>{number.format(row.count)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-muted">{t("noQuotes")}</p>
              )}
            </div>
          </Disclosure>
        ) : null}
      </CardBody>
    </Card>
  );
}
