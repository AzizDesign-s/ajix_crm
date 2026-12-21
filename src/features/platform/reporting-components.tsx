import { Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/overlay";
import { Card, CardBody } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { formatNumber } from "@/lib/utils";

export function ReportUnavailable({ message, retry, href }: { message: string; retry: string; href: string }) {
  return (
    <Card>
      <CardBody role="status">
        <p>{message}</p>
        <Link href={href} className="mt-3 inline-block text-primary underline">
          {retry}
        </Link>
      </CardBody>
    </Card>
  );
}

export function ReportData({
  label,
  locale,
  columns,
  rows,
  empty,
  title,
}: {
  label: string;
  locale: string;
  columns: string[];
  rows: (string | number)[][];
  empty: string;
  title?: string;
}) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="mt-3">
      <Popover
        align="start"
        label={title ?? label}
        className="optimus-report-popover"
        trigger={
          <Button variant="secondary" size="sm">
            <Table2 size={16} aria-hidden="true" />
            {label}
          </Button>
        }
      >
        <div className="optimus-report-heading">{title ?? label}</div>
        <div className="optimus-report-scroll">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                {columns.map((heading) => (
                  <th scope="col" key={heading} className="p-2 text-start text-xs">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(([first, ...cells], idx) => (
                <tr key={idx}>
                  <th scope="row" className="p-2 text-start font-normal">
                    {first}
                  </th>
                  {cells.map((cell, i) => (
                    <td key={i} className="tabular p-2">
                      {typeof cell === "number" ? formatNumber(cell, locale) : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Popover>
    </div>
  );
}
