export function suggestedPackageKey(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)
    .replace(/-$/, "");
  return slug.length >= 2 ? slug : "";
}

export function packageKeyForName(name: string, current: string, edited: boolean, existing: boolean) {
  return edited || existing ? current : suggestedPackageKey(name);
}
