import { redirect } from "@/i18n/navigation";
import { requirePlatform } from "@/lib/auth/platform";
import { buildQueryString, type SearchParams } from "@/lib/list-params";

export default async function LegacyPlatformUsersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  await requirePlatform("platform_users.manage");
  const { locale } = await params;
  const query = buildQueryString(await searchParams, { tab: "users" });
  redirect({ href: "/admin/settings" + query, locale });
}
