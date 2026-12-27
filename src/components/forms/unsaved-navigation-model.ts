/** Only same-tab, same-origin route changes are intercepted. Browser unload covers external navigation. */
export function unsavedNavigationTarget(
  current: string,
  href: string,
  options: { modified?: boolean; target?: string | null; download?: boolean; button?: number } = {},
) {
  if (
    options.modified ||
    options.download ||
    (options.button !== undefined && options.button !== 0) ||
    (options.target && options.target.toLowerCase() !== "_self")
  )
    return null;
  try {
    const from = new URL(current),
      to = new URL(href, from);
    if (!["http:", "https:"].includes(to.protocol) || to.origin !== from.origin || to.pathname.startsWith("//"))
      return null;
    if (to.pathname === from.pathname && to.search === from.search) return null;
    return to.pathname + to.search + to.hash;
  } catch {
    return null;
  }
}
