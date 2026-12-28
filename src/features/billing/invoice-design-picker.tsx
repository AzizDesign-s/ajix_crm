"use client";

import { Download, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Modal } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { invoiceDesign, invoiceDesignKey, invoiceDesigns, type InvoiceDesign } from "./invoice-design-model";

/** A small drawing of each layout, so the choice is made by eye. */
function Thumbnail({ design }: { design: InvoiceDesign }) {
  const navy = "#0b1c45",
    gold = "#e3ad18",
    line = "#d6dde8",
    soft = "#aab6c8";
  const rows = (x: number, y: number, width: number) =>
    [0, 1, 2, 3].map((i) => <rect key={i} x={x} y={y + i * 9} width={width} height="3" rx="1.5" fill={line} />);
  return (
    <svg viewBox="0 0 120 160" aria-hidden className="w-full rounded-md border border-border bg-white shadow-xs">
      {design === "midnight" ? (
        <>
          <rect width="120" height="44" fill={navy} />
          <rect y="44" width="120" height="2" fill={gold} />
          <rect x="10" y="11" width="11" height="11" rx="2.5" fill="#fff" />
          <rect x="76" y="11" width="34" height="8" rx="2" fill="#f4cf5c" />
          <rect x="10" y="33" width="100" height="25" rx="4" fill="#fff" stroke={line} />
          <rect x="16" y="40" width="30" height="4" rx="2" fill={navy} />
          <rect x="82" y="40" width="22" height="7" rx="2" fill={gold} />
          <rect x="10" y="70" width="100" height="1.5" fill={gold} />
          {rows(10, 78, 100)}
          <rect x="64" y="122" width="46" height="13" rx="3" fill={navy} />
        </>
      ) : design === "executive" ? (
        <>
          <rect width="6" height="160" fill={navy} />
          <rect x="6" width="2" height="160" fill={gold} />
          <rect x="18" y="12" width="42" height="10" rx="2" fill={navy} />
          <rect x="98" y="12" width="12" height="12" rx="3" fill={gold} />
          <rect x="18" y="36" width="34" height="22" rx="3" fill="#eef2f8" />
          <rect x="55" y="36" width="27" height="22" rx="3" fill="#eef2f8" />
          <rect x="85" y="36" width="25" height="22" rx="3" fill="#fdf3d3" />
          <rect x="18" y="68" width="92" height="7" rx="1.5" fill={navy} />
          {rows(18, 81, 92)}
          <rect x="66" y="124" width="44" height="13" rx="3" fill="#fdeeb8" />
        </>
      ) : design === "minimal" ? (
        <>
          <rect x="14" y="14" width="22" height="4" rx="2" fill={navy} />
          <rect x="14" y="34" width="58" height="13" rx="2" fill="#0f172a" />
          <rect x="14" y="58" width="26" height="3" rx="1.5" fill={soft} />
          <rect x="14" y="64" width="20" height="3" rx="1.5" fill={line} />
          <rect x="78" y="58" width="28" height="3" rx="1.5" fill={line} />
          <rect x="14" y="80" width="92" height="1" fill="#0f172a" />
          {rows(14, 87, 92)}
          <rect x="66" y="126" width="40" height="1" fill="#0f172a" />
          <rect x="78" y="131" width="28" height="6" rx="2" fill="#0f172a" />
        </>
      ) : (
        <>
          <rect x="10" y="9" width="100" height="3" rx="1.5" fill={navy} />
          <rect x="10" y="20" width="34" height="7" rx="2" fill={soft} />
          <rect x="80" y="20" width="30" height="8" rx="2" fill={navy} />
          <rect x="10" y="40" width="100" height="22" rx="3" fill="#f3f6fa" stroke={line} />
          <rect x="10" y="71" width="100" height="8" rx="2" fill={navy} />
          {rows(10, 85, 100)}
          <rect x="66" y="126" width="44" height="10" rx="2" fill={navy} />
        </>
      )}
    </svg>
  );
}

export function InvoiceDesignPicker({
  href,
  label,
  number,
  size = "md",
}: {
  /** The PDF address, already carrying the language and scope. */
  href: string;
  label: string;
  number: string;
  size?: "sm" | "md";
}) {
  const t = useTranslations("invoiceDesign");
  const name = useId();
  const [chosen, setChosen] = useState<InvoiceDesign>("midnight");
  const choose = (design: InvoiceDesign) => {
    setChosen(design);
    try {
      localStorage.setItem(invoiceDesignKey, design);
    } catch {
      // Blocked storage only means the choice is not remembered.
    }
  };
  const address = href + "&design=" + chosen;
  return (
    <Modal
      size="lg"
      title={t("title")}
      description={t("description", { number })}
      onOpenChange={(open) => {
        if (!open) return;
        try {
          setChosen(invoiceDesign(localStorage.getItem(invoiceDesignKey)));
        } catch {
          // The first design stays selected.
        }
      }}
      trigger={
        <Button variant="outline" size={size} aria-label={label + ": " + number}>
          <Download aria-hidden />
          {label}
        </Button>
      }
      footer={
        <>
          <a href={address + "&view=1"} target="_blank" rel="noopener" className={buttonClass("outline")}>
            <ExternalLink aria-hidden />
            {t("preview")}
          </a>
          <a href={address} className={buttonClass("primary")}>
            <Download aria-hidden />
            {t("download")}
          </a>
        </>
      }
    >
      <fieldset>
        <legend className="sr-only">{t("title")}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {invoiceDesigns.map((design) => (
            <label
              key={design}
              className={cn(
                "cursor-pointer rounded-xl border p-2.5 transition-[border-color,box-shadow] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
                chosen === design
                  ? "border-action shadow-md ring-1 ring-action"
                  : "border-border hover:border-border-strong",
              )}
            >
              <Thumbnail design={design} />
              <span className="mt-2 flex items-start gap-2">
                <input
                  type="radio"
                  name={name}
                  value={design}
                  checked={chosen === design}
                  onChange={() => choose(design)}
                  className="mt-1 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{t(`names.${design}`)}</span>
                  <span className="block text-xs text-muted">{t(`notes.${design}`)}</span>
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-4 text-xs text-muted">{t("remembered")}</p>
    </Modal>
  );
}
