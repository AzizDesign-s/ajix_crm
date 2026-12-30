export type PanelBlock = { ids: string[]; cards: boolean; full: boolean };

/**
 * Places dashboard panels in two columns without holes: number cards that follow each other share one row, and
 * a panel with nobody beside it takes the full width.
 */
export function arrangePanels(
  ids: string[],
  isCards: (id: string) => boolean,
  isWide: (id: string) => boolean,
): PanelBlock[] {
  const blocks: PanelBlock[] = [];
  let single: PanelBlock | null = null;
  for (const id of ids) {
    if (isCards(id)) {
      if (single) single.full = true;
      single = null;
      const last = blocks.at(-1);
      if (last?.cards) last.ids.push(id);
      else blocks.push({ ids: [id], cards: true, full: true });
      continue;
    }
    const block: PanelBlock = { ids: [id], cards: false, full: isWide(id) };
    blocks.push(block);
    if (block.full) {
      if (single) single.full = true;
      single = null;
    } else single = single ? null : block;
  }
  if (single) single.full = true;
  return blocks;
}
