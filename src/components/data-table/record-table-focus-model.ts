export type TableFocusMode = "viewport" | "expanded";
export function tableFocusMode(
  ancestors: readonly {
    transform: string;
    perspective: string;
    filter: string;
    backdropFilter: string;
    contain: string;
    containerType: string;
    willChange: string;
  }[],
): TableFocusMode {
  return ancestors.some(
    (styles) =>
      [styles.transform, styles.perspective, styles.filter, styles.backdropFilter].some((value) =>
        Boolean(value && value !== "none"),
      ) ||
      /\b(layout|paint|strict|content)\b/.test(styles.contain) ||
      Boolean(styles.containerType && styles.containerType !== "normal") ||
      /\b(transform|perspective|filter|backdrop-filter|contain)\b/.test(styles.willChange),
  )
    ? "expanded"
    : "viewport";
}

export function shouldExitTableFocus(
  event: Pick<KeyboardEvent, "key" | "defaultPrevented" | "isComposing">,
  inside: boolean,
) {
  return inside && event.key === "Escape" && !event.defaultPrevented && !event.isComposing;
}
