export function tableSortState(direction?: "asc" | "desc") {
  return direction === "asc" ? "ascending" : direction === "desc" ? "descending" : undefined;
}

export function tableSortLabel(column: string, locale: string) {
  return locale === "ar" ? `${column}: ترتيب` : `${column}: sort`;
}
