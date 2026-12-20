import Image from "next/image";
import { useLocale } from "next-intl";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";
import s from "./powered-by-brand.module.css";

export function PoweredByBrand({ compact = false, className }: { compact?: boolean; className?: string }) {
  const locale = useLocale();

  return (
    <div className={cn(s.brand, className)}>
      <Image src="/ajix-technologies-icon.svg" width={20} height={20} alt="" unoptimized />
      <span className={compact ? "sr-only" : undefined}>
        {locale === "ar" ? "\u0628\u062f\u0639\u0645 \u0645\u0646" : "Powered by"}{" "}
        <strong dir="ltr">{siteConfig.company}</strong>
      </span>
    </div>
  );
}
