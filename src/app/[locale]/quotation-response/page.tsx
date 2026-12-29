import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PublicFrame } from "@/components/layouts/public-frame";
import { CustomerQuotationResponse } from "@/features/quotations/customer-response-public";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("quotationCustomerLink");
  return { title: t("publicTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default function QuotationResponsePage() {
  return (
    <PublicFrame center width="narrow">
      <CustomerQuotationResponse />
    </PublicFrame>
  );
}
