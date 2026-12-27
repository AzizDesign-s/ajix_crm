import "server-only";
import { getTranslations } from "next-intl/server";
import { customFieldValidationMessages, type CustomFieldValidationMessages } from "./custom-fields";
export async function localizedCustomFieldMessages(): Promise<CustomFieldValidationMessages> {
  const t = await getTranslations("customFieldValidation");
  return Object.fromEntries(
    Object.keys(customFieldValidationMessages).map((key) => [key, t(key)]),
  ) as CustomFieldValidationMessages;
}
