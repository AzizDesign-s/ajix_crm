"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usageCsv } from "./platform-usage-csv";

export function UsageExport({ label, rows }: { label: string; rows: (string | number | null)[][] }) {
  function download() {
    const url = URL.createObjectURL(new Blob([usageCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ajix-usage-current-page.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Button type="button" variant="outline" onClick={download}>
      <Download className="size-4" aria-hidden="true" />
      {label}
    </Button>
  );
}
