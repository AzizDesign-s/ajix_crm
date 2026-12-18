import "server-only";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

/** Locale-aware redirect usable from server components and actions. */
export async function go(href: string): Promise<never> {
  const locale = await getLocale();
  redirect({ href, locale });
  throw new Error("unreachable");
}
