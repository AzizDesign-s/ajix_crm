import "server-only";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { registerFonts } from "./document";

export type PdfReport = {
  locale: "en" | "ar";
  title: string;
  organization: string;
  period: string;
  columns: { label: string; numeric: boolean }[];
  rows: string[][];
  footer: string;
};

const styles = StyleSheet.create({
  page: {
    padding: 36,
    paddingBottom: 48,
    fontSize: 9,
    color: "#0f172a",
    fontFamily: ["PlexLatin", "PlexArabic"] as unknown as string,
    lineHeight: 1.45,
  },
  title: { fontSize: 18, fontWeight: 600, color: "#10233e" },
  muted: { color: "#64748b" },
  head: { backgroundColor: "#142844", color: "#ffffff", fontWeight: 600, borderRadius: 3, marginTop: 16 },
  cell: { flex: 1, minWidth: 0, paddingVertical: 5, paddingHorizontal: 5 },
  line: { borderBottomWidth: 0.5, borderBottomColor: "#e2e8f0" },
  footer: { position: "absolute", bottom: 20, left: 36, right: 36, justifyContent: "space-between", fontSize: 8 },
});

function ReportDocument({ data }: { data: PdfReport }) {
  const rtl = data.locale === "ar";
  const row = rtl ? "row-reverse" : "row";
  const start = rtl ? "right" : "left";
  const end = rtl ? "left" : "right";
  const align = (index: number) => ({ textAlign: data.columns[index]?.numeric ? end : start }) as const;
  return (
    <Document title={data.title} author={data.organization} creator="AJIX CRM" language={data.locale}>
      <Page size="A4" orientation={data.columns.length > 5 ? "landscape" : "portrait"} style={styles.page}>
        <Text style={[styles.title, { textAlign: start }]}>{data.title}</Text>
        <Text style={{ textAlign: start, fontWeight: 600 }}>{data.organization}</Text>
        <Text style={[styles.muted, { textAlign: start }]}>{data.period}</Text>
        <View style={[styles.head, { flexDirection: row }]} fixed>
          {data.columns.map((column, index) => (
            <Text key={index} style={[styles.cell, align(index)]}>
              {column.label}
            </Text>
          ))}
        </View>
        {data.rows.map((cells, line) => (
          <View key={line} style={[styles.line, { flexDirection: row }]} wrap={false}>
            {cells.map((cell, index) => (
              <Text key={index} style={[styles.cell, align(index)]}>
                {cell}
              </Text>
            ))}
          </View>
        ))}
        <View style={[styles.footer, styles.muted, { flexDirection: row }]} fixed>
          <Text>{data.footer}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderReportPdf(data: PdfReport): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<ReportDocument data={data} />);
}
