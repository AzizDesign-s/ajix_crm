import "server-only";
import { getTranslations } from "next-intl/server";
import { companyFormSections, contactFormSections } from "@/features/contacts/form";
import { dealFormSections } from "@/features/deals/form";
import { leadFormSections } from "@/features/leads/form";
import { productFormSections } from "@/features/products/form";
import type { WorkspaceContext } from "@/lib/permissions";
import { layoutFields, type LayoutEntity } from "./record-layout-model";

/** Every field of a record's standard form, before any layout is applied. */
export async function standardLayoutFields(ctx: WorkspaceContext, entity: LayoutEntity, locale: string) {
  const sections = await {
    lead: () => leadFormSections(ctx, locale, "create", false),
    contact: () => contactFormSections(ctx, locale, true, null, false, false),
    company: () => companyFormSections(ctx, locale, true, true, false),
    deal: () => dealFormSections(ctx, locale, "create", null, null, false),
    product: () => productFormSections(ctx, locale, false),
  }[entity]();
  const t = await getTranslations("common");
  return layoutFields(sections, t("yes"), t("no"));
}
