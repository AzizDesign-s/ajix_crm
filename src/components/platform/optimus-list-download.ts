import type { ReactNode } from "react";
import { usageCsv } from "@/features/platform/platform-usage-csv";

type Download = { id: string; rtl: boolean; headers: string[]; values: string[][]; format: "pdf" | "xlsx" };

export async function downloadListPage({ id, rtl, headers, values, format }: Download) {
  let blob: Blob;
  if (format === "xlsx") {
    const { Workbook } = await import("exceljs");
    const wb = new Workbook();
    const ws = wb.addWorksheet(rtl ? "السجلات" : "Records", {
      views: [{ state: "frozen", ySplit: 1, rightToLeft: rtl }],
    });
    ws.columns = headers.map((header) => ({ header, width: Math.max(16, Math.min(38, header.length + 8)) }));
    ws.addRows(values);
    ws.getRow(1).font = { bold: true };
    const buffer = await wb.xlsx.writeBuffer();
    blob = new Blob([new Uint8Array(buffer)], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  } else {
    const [{ createElement: h }, { Document, Page, View, Text, Font, pdf }] = await Promise.all([
      import("react"),
      import("@react-pdf/renderer"),
    ]);
    if (rtl) {
      Font.register({ family: "AjixDirectoryArabic", src: "/fonts/plex-arabic-400.woff" });
    }
    Font.register({ family: "AjixDirectoryLatin", src: "/fonts/plex-latin-400.woff" });
    const row = (cells: string[], index: number, header = false) =>
      h(
        View,
        {
          key: index,
          wrap: false,
          style: {
            width: "100%",
            flexDirection: rtl ? "row-reverse" : "row",
            paddingVertical: 5,
            borderBottomColor: "#d7deea",
            borderBottomWidth: 1,
            backgroundColor: header ? "#edf2f8" : "#ffffff",
          },
        },
        ...(cells.map((cell, i) =>
          h(
            Text,
            {
              key: i,
              style: {
                flex: 1,
                minWidth: 0,
                paddingHorizontal: 5,
                fontFamily: /[\u0600-\u06ff]/.test(cell) ? "AjixDirectoryArabic" : "AjixDirectoryLatin",
                fontSize: 9,
                textAlign: rtl ? "right" : "left",
                lineHeight: 1.3,
              },
            },
            cell.replace(/\r?\n/g, " · ").slice(0, 380),
          ),
        ) as ReactNode[]),
      );
    blob = await pdf(
      h(
        Document,
        { title: id },
        h(
          Page,
          { size: "A4", orientation: "landscape", style: { padding: 24 } },
          row(headers, -1, true),
          ...values.map((cells, index) => row(cells, index)),
        ),
      ),
    ).toBlob();
  }
  saveDownload(blob, id + "-current-page." + format);
}

export function downloadListCsv(filename: string, rows: (string | number | null)[][]) {
  saveDownload(new Blob([usageCsv(rows)], { type: "text/csv;charset=utf-8" }), filename);
}

function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
