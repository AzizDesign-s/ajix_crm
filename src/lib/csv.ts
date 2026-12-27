/**
 * CSV serialisation with protection against spreadsheet formula injection
 * (cells beginning with = + - @ tab or carriage return are prefixed).
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[\t\r\n]|^[\s\u200B-\u200D\uFEFF]*[=+\-@]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(columns: { key: string; label: string }[], rows: Record<string, unknown>[]) {
  const header = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => csvCell(row[c.key])).join(",")).join("\r\n");
  // BOM so Excel opens UTF-8 (Arabic) correctly
  return `﻿${header}\r\n${body}`;
}
