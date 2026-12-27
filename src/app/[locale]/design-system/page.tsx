import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DesignSystemGallery } from "@/features/design-system/gallery";

export const metadata = { title: "Design system", robots: { index: false, follow: false } };

/** For the people building AJIX. It exists in development, or where a test build asks for it by name. */
export default async function DesignSystemPage({ params }: { params: Promise<{ locale: string }> }) {
  await connection();
  if (process.env.NODE_ENV !== "development" && process.env.AJIX_DESIGN_GALLERY !== "1") notFound();
  const { locale } = await params;
  return <DesignSystemGallery locale={locale} />;
}
