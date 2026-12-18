import "server-only";
import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

let registered = false;
function registerFonts() {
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
  muted: { color: "#64748b" },
  small: { fontSize: 8.5 },
  cell: { paddingVertical: 6, paddingHorizontal: 4 },
  th: { fontSize: 8, color: "#64748b", fontWeight: 600, textTransform: "uppercase" },
  rowBorder: { borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0" },
  sectionTitle: { fontSize: 9, fontWeight: 600, marginBottom: 3, color: "#334155" },
});

function QuoteDoc({ data }: { data: PdfDocumentData }) {
  const rtl = data.locale === "ar";
  const row = rtl ? "row-reverse" : "row";
  const align = rtl ? "right" : "left";
  const opposite = rtl ? "left" : "right";
  const cols = [
    { key: "name", label: data.headers.item, width: "40%", align },
    { key: "quantity", label: data.headers.qty, width: "10%", align: opposite },
    { key: "unitPrice", label: data.headers.unitPrice, width: "15%", align: opposite },
    { key: "discount", label: data.headers.discount, width: "10%", align: opposite },
    { key: "tax", label: data.headers.tax, width: "10%", align: opposite },
    { key: "total", label: data.headers.total, width: "15%", align: opposite },
  ] as const;

  return (
    <Document
      title={`${data.title} ${data.number}`}
      author={data.issuer.name}
      creator="AJIX CRM"
      language={data.locale}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.bar} fixed />
        <View style={{ flexDirection: row, justifyContent: "space-between", marginBottom: 24 }}>
          <View style={{ maxWidth: "55%" }}>
            <Text style={{ fontSize: 13, fontWeight: 600, textAlign: align }}>{data.issuer.name}</Text>
            {data.issuer.lines.map((l, i) => (
              <Text key={i} style={[styles.muted, { textAlign: align }]}>
                {l}
              </Text>
            ))}
          </View>
          <View>
            <Text style={[styles.title, { textAlign: opposite }]}>{data.title}</Text>
            <Text style={{ textAlign: opposite, fontWeight: 600 }}>{data.number}</Text>
            {data.status ? (
              <Text style={[styles.muted, styles.small, { textAlign: opposite }]}>{data.status}</Text>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: row, justifyContent: "space-between", marginBottom: 20 }}>
          <View style={{ maxWidth: "55%" }}>
            <Text style={[styles.th, { textAlign: align, marginBottom: 3 }]}>{data.recipient.label}</Text>
            <Text style={{ fontWeight: 600, textAlign: align }}>{data.recipient.name}</Text>
            {data.recipient.lines.map((l, i) => (
              <Text key={i} style={[styles.muted, { textAlign: align }]}>
                {l}
              </Text>
            ))}
          </View>
          <View style={{ minWidth: 170 }}>
            {data.meta.map((m) => (
              <View key={m.label} style={{ flexDirection: row, justifyContent: "space-between", gap: 12 }}>
                <Text style={styles.muted}>{m.label}</Text>
                <Text style={{ fontWeight: 600 }}>{m.value}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={[{ flexDirection: row, backgroundColor: "#f1f5f9", borderRadius: 3 }]} fixed>
          {cols.map((c) => (
            <Text key={c.key} style={[styles.cell, styles.th, { width: c.width, textAlign: c.align }]}>
              {c.label}
            </Text>
          ))}
        </View>
        {data.lines.map((line, i) => (
          <View key={i} style={[{ flexDirection: row }, styles.rowBorder]} wrap={false}>
            <View style={[styles.cell, { width: "40%" }]}>
              <Text style={{ fontWeight: 600, textAlign: align }}>{line.name}</Text>
              {line.description ? (
                <Text style={[styles.muted, styles.small, { textAlign: align }]}>{line.description}</Text>
              ) : null}
            </View>
            <Text style={[styles.cell, { width: "10%", textAlign: opposite }]}>{`${line.quantity} ${line.unit}`}</Text>
            <Text style={[styles.cell, { width: "15%", textAlign: opposite }]}>{line.unitPrice}</Text>
            <Text style={[styles.cell, { width: "10%", textAlign: opposite }]}>{line.discount}</Text>
            <Text style={[styles.cell, { width: "10%", textAlign: opposite }]}>{line.tax}</Text>
            <Text style={[styles.cell, { width: "15%", textAlign: opposite, fontWeight: 600 }]}>{line.total}</Text>
          </View>
        ))}

        <View style={{ flexDirection: row, justifyContent: "flex-end", marginTop: 14 }} wrap={false}>
          <View style={{ width: 230 }}>
            {data.totals.map((t) => (
              <View
                key={t.label}
                style={[
                  { flexDirection: row, justifyContent: "space-between", paddingVertical: 3 },
                  t.strong ? { borderTopWidth: 1, borderTopColor: "#0f172a", marginTop: 4, paddingTop: 6 } : {},
                ]}
              >
                <Text style={t.strong ? { fontWeight: 600, fontSize: 11 } : styles.muted}>{t.label}</Text>
                <Text style={t.strong ? { fontWeight: 600, fontSize: 11 } : {}}>{t.value}</Text>
              </View>
            ))}
          </View>
        </View>

        {data.sections
          .filter((s) => s.body?.trim())
          .map((s) => (
            <View key={s.title} style={{ marginTop: 18 }} wrap={false}>
              <Text style={[styles.sectionTitle, { textAlign: align }]}>{s.title}</Text>
              <Text style={[styles.muted, { textAlign: align }]}>{s.body}</Text>
            </View>
          ))}

        <View
          style={{
            position: "absolute",
            bottom: 24,
            left: 40,
            right: 40,
            flexDirection: row,
            justifyContent: "space-between",
          }}
          fixed
        >
          <Text style={[styles.muted, styles.small]}>{data.footer}</Text>
          <Text
            style={[styles.muted, styles.small]}
            render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}

export async function renderPdf(data: PdfDocumentData): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<QuoteDoc data={data} />);
}
