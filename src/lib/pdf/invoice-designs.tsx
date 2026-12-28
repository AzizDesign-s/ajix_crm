import { Document, Image as PdfImage, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { InvoiceDesign } from "@/features/billing/invoice-design-model";
import type { PdfDocumentData } from "./document";

const navy = "#0b1c45";
const gold = "#e3ad18";
const goldInk = "#8a6207";
const ink = "#0f172a";
const soft = "#5b6b82";
const line = "#dfe5ee";
/** Clear space above the table on continuation pages; each first page takes it back for its own heading. */
const TOP = 34;

type Look = {
  headFill?: string;
  headInk: string;
  headRule: string;
  stripe?: string;
  totalFill?: string;
  totalInk: string;
  pad: number;
};
const looks: Record<Exclude<InvoiceDesign, "classic">, Look> = {
  midnight: { headInk: navy, headRule: gold, stripe: "#f6f8fc", totalFill: navy, totalInk: "#ffffff", pad: 40 },
  executive: { headFill: navy, headInk: "#ffffff", headRule: navy, totalFill: "#fdf3d3", totalInk: navy, pad: 28 },
  minimal: { headInk: soft, headRule: ink, totalInk: ink, pad: 52 },
};

const s = StyleSheet.create({
  page: {
    fontSize: 9.5,
    color: ink,
    fontFamily: ["PlexLatin", "PlexArabic"] as unknown as string,
    lineHeight: 1.45,
    paddingBottom: 62,
  },
  label: { fontSize: 8, fontWeight: 600, color: soft },
  strong: { fontWeight: 600 },
  cell: { paddingVertical: 7, paddingHorizontal: 5 },
  badge: {
    fontSize: 8.5,
    fontWeight: 600,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "#fff2cc",
    color: "#633e09",
  },
});

/** The three designed invoices. Direction, columns and totals are shared, so none of them can state a figure differently. */
export function DesignedInvoice({
  data,
  logo,
  design,
}: {
  data: PdfDocumentData;
  logo?: Buffer;
  design: Exclude<InvoiceDesign, "classic">;
}) {
  const look = looks[design];
  const rtl = data.locale === "ar";
  const row = rtl ? "row-reverse" : "row";
  const align = rtl ? "right" : "left";
  const opposite = rtl ? "left" : "right";
  const near = rtl ? "flex-end" : "flex-start";
  const far = rtl ? "flex-start" : "flex-end";
  // Arabic letters reach further below the line than Latin ones.
  const titleLeading = rtl ? 1.6 : 1.25;
  const due = data.totals.at(-1);
  const columns = [
    { key: "name", label: data.headers.item, width: "28%", align },
    { key: "quantity", label: data.headers.qty, width: "7%", align: opposite },
    { key: "unitPrice", label: data.headers.unitPrice, width: "20%", align: opposite },
    { key: "discount", label: data.headers.discount, width: "15%", align: opposite },
    { key: "tax", label: data.headers.tax, width: "9%", align: opposite },
    { key: "total", label: data.headers.total, width: "21%", align: opposite },
  ] as const;

  const badge = data.status ? <Text style={s.badge}>{data.status}</Text> : null;
  const lines = (values: string[], color: string) =>
    values.map((value, i) => (
      <Text key={i} style={{ color, textAlign: align }}>
        {value}
      </Text>
    ));
  const recipient = (color = soft) => (
    <View style={{ flexShrink: 1 }}>
      <Text style={[s.label, { textAlign: align, marginBottom: 3, color }]}>{data.recipient.label}</Text>
      <Text style={[s.strong, { fontSize: 11, textAlign: align }]}>{data.recipient.name}</Text>
      {lines(data.recipient.lines, color)}
    </View>
  );

  const table = (
    <>
      <View
        fixed
        style={{
          flexDirection: row,
          borderBottomWidth: 1.5,
          borderBottomColor: look.headRule,
          backgroundColor: look.headFill,
          borderRadius: look.headFill ? 3 : 0,
        }}
      >
        {columns.map((column) => (
          <Text
            key={column.key}
            style={[s.cell, s.label, { color: look.headInk, width: column.width, textAlign: column.align }]}
          >
            {column.label}
          </Text>
        ))}
      </View>
      {data.lines.map((item, i) => (
        <View
          key={i}
          wrap={false}
          style={{
            flexDirection: row,
            borderBottomWidth: 0.5,
            borderBottomColor: line,
            backgroundColor: i % 2 === 1 ? look.stripe : undefined,
          }}
        >
          <View style={[s.cell, { width: columns[0].width }]}>
            <Text style={[s.strong, { textAlign: align }]}>{item.name}</Text>
            {item.description ? (
              <Text style={{ color: soft, fontSize: 8.5, textAlign: align }}>{item.description}</Text>
            ) : null}
          </View>
          <Text style={[s.cell, { width: columns[1].width, textAlign: opposite }]}>
            {(item.quantity + " " + item.unit).trim()}
          </Text>
          <Text style={[s.cell, { width: columns[2].width, textAlign: opposite }]}>{item.unitPrice}</Text>
          <Text style={[s.cell, { width: columns[3].width, textAlign: opposite }]}>{item.discount}</Text>
          <Text style={[s.cell, { width: columns[4].width, textAlign: opposite }]}>{item.tax}</Text>
          <Text style={[s.cell, s.strong, { width: columns[5].width, textAlign: opposite }]}>{item.total}</Text>
        </View>
      ))}
    </>
  );

  const totals = (
    <View style={{ flexDirection: row, justifyContent: "flex-end", marginTop: 16 }} wrap={false}>
      <View style={{ width: 250 }}>
        {data.totals.map((entry, i) => {
          const final = i === data.totals.length - 1;
          return (
            <View
              key={entry.label}
              style={{
                flexDirection: row,
                justifyContent: "space-between",
                alignItems: "center",
                paddingVertical: final ? 9 : 3,
                paddingHorizontal: 10,
                marginTop: final ? 7 : 0,
                backgroundColor: final ? look.totalFill : undefined,
                color: final ? look.totalInk : ink,
                borderRadius: final && look.totalFill ? 5 : 0,
                borderTopWidth: final && !look.totalFill ? 1.5 : 0,
                borderTopColor: ink,
              }}
            >
              <Text style={entry.strong ? { fontWeight: 600, fontSize: final ? 11 : 10 } : { color: soft }}>
                {entry.label}
              </Text>
              <Text style={{ fontWeight: entry.strong ? 600 : 400, fontSize: final ? 13 : 10 }}>{entry.value}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );

  const notes = data.sections
    .filter((section) => section.body?.trim())
    .map((section) => (
      <View key={section.title} style={{ marginTop: 20, borderTopWidth: 0.5, borderTopColor: line, paddingTop: 9 }}>
        <Text style={[s.label, { textAlign: align, marginBottom: 3 }]}>{section.title}</Text>
        <Text style={{ textAlign: align }}>{section.body}</Text>
      </View>
    ));

  const meta = (color = soft, valueColor = ink) =>
    data.meta.map((entry) => (
      <View key={entry.label} style={{ flexDirection: row, justifyContent: "space-between", gap: 14 }}>
        <Text style={{ color }}>{entry.label}</Text>
        <Text style={{ fontWeight: 600, color: valueColor }}>{entry.value}</Text>
      </View>
    ));

  const dueBlock = (color: string, size: number, side: typeof align | typeof opposite) =>
    due ? (
      <View>
        <Text style={[s.label, { textAlign: side }]}>{due.label}</Text>
        <Text style={{ fontSize: size, lineHeight: 1.3, fontWeight: 600, color, textAlign: side }}>{due.value}</Text>
      </View>
    ) : null;

  let body;
  if (design === "midnight")
    body = (
      <>
        <View
          style={{
            backgroundColor: navy,
            paddingHorizontal: look.pad,
            paddingTop: 34,
            marginTop: -TOP,
            paddingBottom: 58,
            flexDirection: row,
            justifyContent: "space-between",
          }}
        >
          <View style={{ maxWidth: "55%" }}>
            <View style={{ flexDirection: row, alignItems: "center", gap: 10, marginBottom: 8 }}>
              {logo ? (
                <View style={{ backgroundColor: "#ffffff", borderRadius: 7, padding: 5 }}>
                  <PdfImage src={logo} style={{ width: 28, height: 28 }} />
                </View>
              ) : null}
              <Text style={{ color: "#ffffff", fontSize: 15, fontWeight: 600 }}>{data.issuer.name}</Text>
            </View>
            {lines(data.issuer.lines, "#c6d4ec")}
          </View>
          <View style={{ alignItems: far }}>
            <Text style={{ color: "#f4cf5c", fontSize: 27, lineHeight: titleLeading, fontWeight: 600 }}>
              {data.title}
            </Text>
            <Text style={{ color: "#ffffff", fontWeight: 600, marginBottom: 6 }}>{data.number}</Text>
            {badge}
          </View>
        </View>
        <View style={{ height: 3, backgroundColor: gold }} />
        <View style={{ paddingHorizontal: look.pad }}>
          <View
            wrap={false}
            style={{
              marginTop: -40,
              marginBottom: 22,
              padding: 16,
              flexDirection: row,
              justifyContent: "space-between",
              gap: 20,
              backgroundColor: "#ffffff",
              borderRadius: 9,
              borderWidth: 0.75,
              borderColor: line,
            }}
          >
            <View style={{ width: "36%" }}>{recipient()}</View>
            <View style={{ width: "26%" }}>{meta()}</View>
            <View style={{ width: "32%" }}>{dueBlock(goldInk, 14, opposite)}</View>
          </View>
          {table}
          {totals}
          {notes}
        </View>
      </>
    );
  else if (design === "executive")
    body = (
      <>
        <View fixed style={{ position: "absolute", top: 0, bottom: 0, width: 12, backgroundColor: navy, [align]: 0 }} />
        <View fixed style={{ position: "absolute", top: 0, bottom: 0, width: 3, backgroundColor: gold, [align]: 12 }} />
        <View
          style={{
            paddingTop: 36 - TOP,
            [rtl ? "paddingRight" : "paddingLeft"]: 43,
            [rtl ? "paddingLeft" : "paddingRight"]: 34,
          }}
        >
          <View style={{ flexDirection: row, justifyContent: "space-between", marginBottom: 24 }}>
            <View>
              <Text style={{ fontSize: 30, lineHeight: titleLeading, fontWeight: 600, color: navy, textAlign: align }}>
                {data.title}
              </Text>
              <Text style={{ color: goldInk, fontWeight: 600, textAlign: align, marginBottom: 6 }}>{data.number}</Text>
              <View style={{ alignItems: near }}>{badge}</View>
            </View>
            <View style={{ alignItems: far, maxWidth: "50%" }}>
              {logo ? <PdfImage src={logo} style={{ width: 40, height: 40, marginBottom: 6 }} /> : null}
              <Text style={[s.strong, { fontSize: 12 }]}>{data.issuer.name}</Text>
              {data.issuer.lines.map((value, i) => (
                <Text key={i} style={{ color: soft, textAlign: opposite }}>
                  {value}
                </Text>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: row, gap: 12, marginBottom: 22 }} wrap={false}>
            <View style={{ flex: 1.25, backgroundColor: "#f3f6fb", borderRadius: 6, padding: 13 }}>{recipient()}</View>
            <View style={{ flex: 1, backgroundColor: "#f3f6fb", borderRadius: 6, padding: 13 }}>{meta()}</View>
            <View style={{ flex: 0.95, backgroundColor: "#fdf3d3", borderRadius: 6, padding: 13 }}>
              {dueBlock(navy, 14, align)}
            </View>
          </View>
          {table}
          {totals}
          {notes}
        </View>
      </>
    );
  else
    body = (
      <View style={{ paddingHorizontal: look.pad, paddingTop: 50 - TOP }}>
        <View style={{ flexDirection: row, justifyContent: "space-between", alignItems: "center", marginBottom: 40 }}>
          <View style={{ flexDirection: row, alignItems: "center", gap: 9 }}>
            {logo ? <PdfImage src={logo} style={{ width: 26, height: 26 }} /> : null}
            <Text style={[s.strong, { fontSize: 11 }]}>{data.issuer.name}</Text>
          </View>
          <View style={{ flexDirection: row, gap: 10, alignItems: "center" }}>
            {badge}
            <Text style={{ color: soft }}>{data.title + " " + data.number}</Text>
          </View>
        </View>
        <View style={{ marginBottom: 34 }}>{dueBlock(ink, 32, align)}</View>
        <View style={{ flexDirection: row, justifyContent: "space-between", gap: 24, marginBottom: 32 }} wrap={false}>
          <View style={{ width: "36%" }}>{recipient()}</View>
          <View style={{ width: "28%" }}>{lines(data.issuer.lines, soft)}</View>
          <View style={{ width: "28%" }}>{meta()}</View>
        </View>
        {table}
        {totals}
        {notes}
      </View>
    );

  return (
    <Document
      title={data.title + " " + data.number}
      author={data.issuer.name}
      creator="AJIX CRM"
      language={data.locale}
    >
      <Page size="A4" style={[s.page, { paddingTop: TOP }]}>
        {body}
        <Text
          fixed
          style={{
            position: "absolute",
            top: 806,
            [align]: look.pad + (design === "executive" ? 15 : 0),
            color: soft,
            fontSize: 8,
            lineHeight: 1.2,
          }}
        >
          {data.footer}
        </Text>
        <Text
          fixed
          style={{ position: "absolute", top: 806, [opposite]: look.pad, color: soft, fontSize: 8, lineHeight: 1.2 }}
          render={({ pageNumber, totalPages }) => pageNumber + " / " + totalPages}
        />
      </Page>
    </Document>
  );
}
