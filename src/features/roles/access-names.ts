/** Reads `accessNames` messages. Both next-intl translators, client and server, fit this shape. */
type AccessNames = { (key: never): string; has: (key: never) => boolean };

const read = (t: AccessNames, key: string, fallback: string) => (t.has(key as never) ? t(key as never) : fallback);

/** A permission in the reader's language, or the stored description for one that has no translation yet. */
export const permissionName = (t: AccessNames, key: string, fallback = key) => read(t, `permission.${key}`, fallback);

export const entityName = (t: AccessNames, entity: string) => read(t, `entity.${entity}`, entity);

/** A record field in the reader's language, or its technical name. */
export const fieldName = (t: AccessNames, field: string) => read(t, `field.${field}`, field);

/** "lead.phone" as "Lead: Phone" in the reader's language. */
export const accessFieldName = (t: AccessNames, key: string) => {
  const [entity = "", field = ""] = key.split(/\.(.*)/s);
  return field ? `${entityName(t, entity)}: ${fieldName(t, field)}` : key;
};
