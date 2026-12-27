import type { Metadata } from "next";
import { CustomerQuotationResponse } from "@/features/quotations/customer-response-public";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function QuotationResponsePage() {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <CustomerQuotationResponse />
    </main>
  );
}
