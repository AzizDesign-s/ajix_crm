import { useRef } from "react";

const FIELD =
  "[data-dialog-body] :is(input:not([type=hidden],[type=checkbox],[type=radio],[type=file],[type=date],[type=datetime-local]), textarea, select):not(:disabled)";

/**
 * Gives focus back to the control that opened a dialog. The dialog library only does this for its own
 * trigger, so a dialog opened from state would otherwise leave keyboard users at the top of the page.
 */
export function useReturnFocus({ focusField = false }: { focusField?: boolean } = {}) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event: Event) => {
      const active = document.activeElement;
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      // A form opens ready to type in. On touch screens that would raise the keyboard over it, so leave it there.
      if (!focusField || !window.matchMedia("(pointer: fine)").matches) return;
      const field = event.currentTarget instanceof HTMLElement && event.currentTarget.querySelector<HTMLElement>(FIELD);
      if (!field) return;
      event.preventDefault();
      field.focus({ preventScroll: true });
    },
    onCloseAutoFocus: (event: Event) => {
      const target = opener.current;
      opener.current = null;
      if (!target?.isConnected) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
    },
  };
}
