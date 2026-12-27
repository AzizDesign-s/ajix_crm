/** Literal, case-insensitive highlighting. Never treat search text as HTML/regex. */
export function highlightSearchParts(label: string, query: string) {
  const term = query.trim().slice(0, 80);
  if (term.length < 2) return [{ text: label, matched: false }];
  const literal = term.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp("(" + literal + ")", "giu");
  return label.split(pattern).flatMap((text, index) => (text ? [{ text, matched: index % 2 === 1 }] : []));
}
