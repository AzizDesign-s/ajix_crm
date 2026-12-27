import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { PanelCard } from "./workspace-panel-parts";
import { PANEL_CARD } from "./workspace-widget-layout";

export type NumberCard = { id: string; label: string };

/** Gives every keyed card in a group a name of its own, so a person can leave single cards out. */
export function numberCards(group: ReactElement<{ children?: ReactNode }> | null): {
  node: ReactNode;
  cards: NumberCard[];
} {
  if (!group) return { node: null, cards: [] };
  const cards: NumberCard[] = [];
  const node = Children.toArray(group.props.children).map((child) => {
    if (!isValidElement<{ label?: unknown }>(child)) return child;
    const id = String(child.key).split("$").pop()!;
    if (!PANEL_CARD.test(id) || typeof child.props.label !== "string") return child;
    cards.push({ id, label: child.props.label });
    return (
      <PanelCard key={id} id={id}>
        {child}
      </PanelCard>
    );
  });
  return { node, cards };
}
