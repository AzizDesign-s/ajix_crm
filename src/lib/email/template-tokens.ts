export type TemplateValues = Record<string, string | null | undefined>;

export function replaceTemplateTokens(
  template: string,
  vars: TemplateValues,
  transform: (value: string) => string = (value) => value,
) {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, key: string) => {
    const value = Object.hasOwn(vars, key) ? vars[key] : undefined;
    return transform(value ?? "");
  });
}
