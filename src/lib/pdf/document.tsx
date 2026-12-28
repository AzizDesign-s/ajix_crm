import "server-only";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { Document, Font, Image as PdfImage, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

import type { InvoiceDesign } from "@/features/billing/invoice-design-model";
import { DesignedInvoice } from "./invoice-designs";

let registered = false;
export function registerFonts() {
  if (registered) return;
  const dir = path.join(process.cwd(), "public", "fonts");
  Font.register({
    family: "PlexLatin",
    fonts: [
      { src: path.join(dir, "plex-latin-400.woff") },
      { src: path.join(dir, "plex-latin-600.woff"), fontWeight: 600 },
    ],
  });
  Font.register({
    family: "PlexArabic",
    fonts: [
      { src: path.join(dir, "plex-arabic-400.woff") },
      { src: path.join(dir, "plex-arabic-600.woff"), fontWeight: 600 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

export type { InvoiceDesign };
export type PdfLine = {
  name: string;
  description?: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  discount: string;
  tax: string;
  total: string;
};

export type PdfDocumentData = {
  locale: "en" | "ar";
  treatment?: "invoice" | "quotation";
  /** Invoices only. Without it the document keeps the classic layout. */
  design?: InvoiceDesign;
  /** Quotation design choices. Other documents keep the standard look. */
  accent?: string;
  hideDiscount?: boolean;
  signature?: { title: string; fields: string[] };
  title: string;
  number: string;
  status?: string;
  issuer: { name: string; lines: string[] };
  recipient: { label: string; name: string; lines: string[] };
  meta: { label: string; value: string }[];
  headers: { item: string; qty: string; unitPrice: string; discount: string; tax: string; total: string };
  lines: PdfLine[];
  totals: { label: string; value: string; strong?: boolean }[];
  sections: { title: string; body: string }[];
  footer: string;
};

const brand = "#4f46e5";

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 9.5,
    color: "#0f172a",
    fontFamily: ["PlexLatin", "PlexArabic"] as unknown as string,
    lineHeight: 1.45,
  },
  bar: { height: 4, backgroundColor: brand, marginBottom: 20, borderRadius: 2 },
  title: { fontSize: 20, fontWeight: 600, color: brand },
  invoiceTitle: { fontSize: 26, lineHeight: 1.25, marginBottom: 7, fontWeight: 600, color: "#10233e" },
  invoiceBar: { height: 4, backgroundColor: "#10233e", marginBottom: 20, borderRadius: 2 },
  issuerLogo: { width: 34, height: 34 },
  invoiceMeta: { backgroundColor: "#f3f6fa", borderRadius: 6, padding: 12, borderWidth: 0.5, borderColor: "#dbe4ef" },
  invoiceHead: { backgroundColor: "#142844", borderRadius: 4 },
  invoiceTh: { color: "#ffffff", fontSize: 8, fontWeight: 600 },
  invoiceTotal: {
    backgroundColor: "#142844",
    borderRadius: 4,
    color: "#ffffff",
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 5,
  },
  invoiceNotes: { borderTopWidth: 0.5, borderTopColor: "#dbe4ef", paddingTop: 10 },
  muted: { color: "#64748b" },
  small: { fontSize: 8.5 },
  cell: { paddingVertical: 6, paddingHorizontal: 4 },
  th: { fontSize: 8, color: "#64748b", fontWeight: 600, textTransform: "uppercase" },
  rowBorder: { borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0" },
  sectionTitle: { fontSize: 9, fontWeight: 600, marginBottom: 3, color: "#334155" },
});

function QuoteDoc({ data, logo }: { data: PdfDocumentData; logo?: Buffer }) {
  const invoice = data.treatment === "invoice" || data.treatment === "quotation";
  const widths = data.hideDiscount
    ? ["44%", "9%", "18%", "0%", "11%", "18%"]
    : invoice
      ? ["34%", "8%", "17%", "14%", "10%", "17%"]
      : ["40%", "10%", "15%", "10%", "10%", "15%"];
  const fill = data.accent ? { backgroundColor: data.accent } : {};
  const ink = data.accent ? { color: data.accent } : {};
  const rtl = data.locale === "ar";
  const row = rtl ? "row-reverse" : "row";
  const align = rtl ? "right" : "left";
  const opposite = rtl ? "left" : "right";
  const allCols = [
    { key: "name", label: data.headers.item, width: widths[0], align },
    { key: "quantity", label: data.headers.qty, width: widths[1], align: opposite },
    { key: "unitPrice", label: data.headers.unitPrice, width: widths[2], align: opposite },
    { key: "discount", label: data.headers.discount, width: widths[3], align: opposite },
    { key: "tax", label: data.headers.tax, width: widths[4], align: opposite },
    { key: "total", label: data.headers.total, width: widths[5], align: opposite },
  ] as const;
  const cols = allCols.filter((c) => !data.hideDiscount || c.key !== "discount");

  return (
    <Document
      title={`${data.title} ${data.number}`}
      author={data.issuer.name}
      creator="AJIX CRM"
      language={data.locale}
    >
      <Page size="A4" style={styles.page}>
        {invoice ? (
          <>
            <View
              fixed
              style={{
                position: "absolute",
                top: 798,
                left: 40,
                right: 40,
                borderTopWidth: 0.5,
                borderTopColor: "#dbe4ef",
              }}
            />
            <Text
              fixed
              style={[
                styles.muted,
                styles.small,
                { position: "absolute", top: 805, ...(rtl ? { right: 40 } : { left: 40 }), lineHeight: 1.2 },
              ]}
            >
              {data.footer}
            </Text>
            <Text
              fixed
              style={[
                styles.muted,
                styles.small,
                { position: "absolute", top: 805, ...(rtl ? { left: 40 } : { right: 40 }), lineHeight: 1.2 },
              ]}
              render={({ pageNumber, totalPages }) => String(pageNumber) + " / " + String(totalPages)}
            />
          </>
        ) : null}
        <View style={[invoice ? styles.invoiceBar : styles.bar, fill]} fixed />
        <View style={{ flexDirection: row, justifyContent: "space-between", marginBottom: 24 }}>
          <View style={{ maxWidth: "55%" }}>
            <View style={{ flexDirection: row, alignItems: "center", gap: 9, marginBottom: invoice ? 7 : 0 }}>
              {logo ? <PdfImage src={logo} style={styles.issuerLogo} /> : null}
              <Text style={{ fontSize: invoice ? 15 : 13, fontWeight: 600, textAlign: align, flexShrink: 1 }}>
                {data.issuer.name}
              </Text>
            </View>
            {data.issuer.lines.map((l, i) => (
              <Text key={i} style={[styles.muted, { textAlign: align }]}>
                {l}
              </Text>
            ))}
          </View>
          <View>
            <Text style={[invoice ? styles.invoiceTitle : styles.title, ink, { textAlign: opposite }]}>
              {data.title}
            </Text>
            <Text style={{ textAlign: opposite, fontWeight: 600 }}>{data.number}</Text>
            {data.status ? (
              <Text
                style={[
                  styles.muted,
                  styles.small,
                  { textAlign: opposite },
                  invoice
                    ? {
                        alignSelf: rtl ? "flex-start" : "flex-end",
                        marginTop: 5,
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 3,
                        backgroundColor: "#fff2cc",
                        color: "#633e09",
                        fontWeight: 600,
                      }
                    : {},
                ]}
              >
                {data.status}
              </Text>
            ) : null}
          </View>
        </View>

        <View
          style={[
            { flexDirection: row, justifyContent: "space-between", marginBottom: 20, gap: invoice ? 16 : 0 },
            invoice ? styles.invoiceMeta : {},
          ]}
          wrap={false}
        >
          <View style={{ maxWidth: "55%" }}>
            <Text style={[styles.th, { textAlign: align, marginBottom: 3 }]}>{data.recipient.label}</Text>
            <Text style={{ fontWeight: 600, textAlign: align }}>{data.recipient.name}</Text>
            {data.recipient.lines.map((l, i) => (
              <Text key={i} style={[styles.muted, { textAlign: align }]}>
                {l}
              </Text>
            ))}
          </View>
          <View style={{ minWidth: 170, flexShrink: 1 }}>
            {data.meta.map((m) => (
              <View key={m.label} style={{ flexDirection: row, justifyContent: "space-between", gap: 12 }}>
                <Text style={styles.muted}>{m.label}</Text>
                <Text style={{ fontWeight: 600 }}>{m.value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View
          style={[
            { flexDirection: row, backgroundColor: "#f1f5f9", borderRadius: 3 },
            invoice ? styles.invoiceHead : {},
            fill,
          ]}
          fixed
        >
          {cols.map((c) => (
            <Text
              key={c.key}
              style={[styles.cell, invoice ? styles.invoiceTh : styles.th, { width: c.width, textAlign: c.align }]}
            >
              {c.label}
            </Text>
          ))}
        </View>
        {data.lines.map((line, i) => (
          <View
            key={i}
            style={[
              { flexDirection: row },
              styles.rowBorder,
              invoice && i % 2 === 1 ? { backgroundColor: "#f7f9fc" } : {},
            ]}
            wrap={false}
          >
            <View style={[styles.cell, { width: widths[0] }]}>
              <Text style={{ fontWeight: 600, textAlign: align }}>{line.name}</Text>
              {line.description ? (
                <Text style={[styles.muted, styles.small, { textAlign: align }]}>{line.description}</Text>
              ) : null}
            </View>
            <Text
              style={[styles.cell, { width: widths[1], textAlign: opposite }]}
            >{`${line.quantity} ${line.unit}`}</Text>
            <Text style={[styles.cell, { width: widths[2], textAlign: opposite }]}>{line.unitPrice}</Text>
            {data.hideDiscount ? null : (
              <Text style={[styles.cell, { width: widths[3], textAlign: opposite }]}>{line.discount}</Text>
            )}
            <Text style={[styles.cell, { width: widths[4], textAlign: opposite }]}>{line.tax}</Text>
            <Text style={[styles.cell, { width: widths[5], textAlign: opposite, fontWeight: 600 }]}>{line.total}</Text>
          </View>
        ))}

        <View style={{ flexDirection: row, justifyContent: "flex-end", marginTop: 14 }} wrap={false}>
          <View style={{ width: invoice ? 248 : 230 }}>
            {data.totals.map((t, index) => {
              const final = invoice && index === data.totals.length - 1;
              return (
                <View
                  key={t.label}
                  style={[
                    { flexDirection: row, justifyContent: "space-between", paddingVertical: 3 },
                    final
                      ? { ...styles.invoiceTotal, ...fill }
                      : t.strong
                        ? { borderTopWidth: 1, borderTopColor: "#0f172a", marginTop: 4, paddingTop: 6 }
                        : {},
                  ]}
                >
                  <Text style={t.strong ? { fontWeight: 600, fontSize: 11 } : styles.muted}>{t.label}</Text>
                  <Text style={t.strong ? { fontWeight: 600, fontSize: 11 } : {}}>{t.value}</Text>
                </View>
              );
            })}
          </View>
        </View>

        {data.sections
          .filter((s) => s.body?.trim())
          .map((s) => (
            <View key={s.title} style={[{ marginTop: 18 }, invoice ? styles.invoiceNotes : {}]} wrap={invoice}>
              <Text style={[styles.sectionTitle, { textAlign: align }]}>{s.title}</Text>
              <Text style={[styles.muted, { textAlign: align }]}>{s.body}</Text>
            </View>
          ))}

        {data.signature ? (
          <View style={{ marginTop: 28 }} wrap={false}>
            <Text style={[styles.sectionTitle, { textAlign: align }]}>{data.signature.title}</Text>
            <View style={{ flexDirection: row, gap: 20, marginTop: 26 }}>
              {data.signature.fields.map((label) => (
                <View key={label} style={{ flex: 1, borderTopWidth: 0.5, borderTopColor: "#64748b", paddingTop: 4 }}>
                  <Text style={[styles.muted, styles.small, { textAlign: align }]}>{label}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!invoice ? (
          <View
            style={{
              position: "absolute",
              bottom: 24,
              left: 40,
              right: 40,
              flexDirection: row,
              justifyContent: "space-between",
              ...(invoice ? { borderTopWidth: 0.5, borderTopColor: "#dbe4ef", paddingTop: 5 } : {}),
            }}
            fixed
          >
            <Text style={[styles.muted, styles.small]}>{data.footer}</Text>
            <Text
              style={[styles.muted, styles.small]}
              render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
            />
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

let invoiceLogo: Promise<Buffer> | undefined;

export async function renderPdf(data: PdfDocumentData, quotationLogo?: Buffer): Promise<Buffer> {
  registerFonts();
  const logo =
    data.treatment === "invoice"
      ? await (invoiceLogo ??= readFile(path.join(process.cwd(), "public", "ajix-invoice-logo.png")))
      : data.treatment === "quotation"
        ? quotationLogo
        : undefined;
  return renderToBuffer(
    data.design && data.design !== "classic" ? (
      <DesignedInvoice data={data} logo={logo} design={data.design} />
    ) : (
      <QuoteDoc data={data} logo={logo} />
    ),
  );
}
