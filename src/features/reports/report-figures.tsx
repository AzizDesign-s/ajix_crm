import { Banknote, Clock, Hash, Percent, TrendingUp, Trophy } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { StatCard, type KpiColor } from "@/components/ui/card";
import { cn, formatNumber } from "@/lib/utils";
import { addableColumns, columnTotal } from "./report-figures-model";
import type { ReportRow } from "./workspace-report-comparison-model";

const kind = (column: string): KpiColor =>
  /value/.test(column)
    ? "money"
    : /lost|overdue/.test(column)
      ? "time"
      : /converted|conversions|won|completed|accepted/.test(column)
        ? "progress"
        : "people";
const icons = { money: <Banknote />, time: <Clock />, progress: <TrendingUp />, people: <Hash />, documents: <Hash /> };
/** More rows than this do not fit a closer look; the table lists them all. */
const MOST = 15;

/** Totals of the report on screen. Averages and rates are never added together. */
export async function ReportFigures({
  report,
  rows,
  numeric,
  monthly,
  name,
  label,
  show,
  isMoney,
  currency,
  locale,
}: {
  report: string;
  rows: ReportRow[];
  numeric: string[];
  monthly: boolean;
  name: (row: ReportRow) => string;
  label: (column: string) => string;
  show: (column: string, value: number) => string;
  isMoney: (column: string) => boolean;
  currency: string;
  locale: string;
}) {
  const [t, tx] = await Promise.all([getTranslations("charts"), getTranslations("reportExtras")]);
  const columns = addableColumns(report, numeric).slice(0, 4);
  if (!columns.length) return null;
  const only = columns.length === 1 ? columns[0]! : null;
  const total = only ? columnTotal(rows, only) : 0;
  const best = only ? rows.reduce((a, b) => (Number(b[only] ?? 0) > Number(a[only] ?? 0) ? b : a)) : null;
  const cards = columns.length + (total > 0 ? 2 : 0);
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", cards === 4 ? "2xl:grid-cols-4" : cards === 3 && "lg:grid-cols-3")}>
      {columns.map((column) => {
        const sum = columnTotal(rows, column);
        const color = kind(column);
        return (
          <StatCard
            key={column}
            color={color}
            icon={icons[color]}
            label={column === "count" ? t("total") : tx("totalOf", { measure: label(column) })}
            value={show(column, sum)}
            hint={tx("totalHint")}
            detail={
              sum > 0 && rows.length > 1 && rows.length <= MOST
                ? {
                    name: label(column),
                    measure: label(column),
                    shape: monthly ? "trend" : "parts",
                    points: rows.map((row) => ({ label: name(row), value: Number(row[column] ?? 0) })),
                    currency: isMoney(column) ? currency : undefined,
                  }
                : undefined
            }
          />
        );
      })}
      {only && best && total > 0 ? (
        <>
          <StatCard
            color="progress"
            icon={<Trophy />}
            label={t("largest")}
            value={show(only, Number(best[only]))}
            hint={name(best)}
          />
          <StatCard
            color="documents"
            icon={<Percent />}
            label={t("shareOfAll")}
            value={formatNumber(Math.round((Number(best[only]) / total) * 100), locale) + "%"}
            hint={name(best)}
          />
        </>
      ) : null}
    </div>
  );
}
