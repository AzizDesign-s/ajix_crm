"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Accordion as RAccordion,
  ContextMenu as RContextMenu,
  Dialog as RDialog,
  DropdownMenu as RDropdown,
  Popover as RPopover,
  Tabs as RTabs,
  Tooltip as RTooltip,
} from "radix-ui";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { useReturnFocus } from "./return-focus";

/* ---------------------------------- Modal --------------------------------- */

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  trigger,
  size = "md",
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  trigger?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const t = useTranslations("common");
  const returnFocus = useReturnFocus({ focusField: true });
  const widths = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl", xl: "max-w-4xl" };
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <RDialog.Trigger asChild>{trigger}</RDialog.Trigger> : null}
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <RDialog.Content
          {...returnFocus}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-border bg-surface-elevated shadow-lg data-[state=closed]:animate-dialog-out data-[state=open]:animate-dialog-in",
            widths[size],
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <RDialog.Title className="text-lg leading-6 font-semibold">{title}</RDialog.Title>
              {description ? (
                <RDialog.Description className="mt-1 text-sm text-muted">{description}</RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{typeof title === "string" ? title : ""}</RDialog.Description>
              )}
            </div>
            <RDialog.Close
              className="-me-1.5 grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground"
              aria-label={t("close")}
            >
              <X className="size-4" />
            </RDialog.Close>
          </div>
          <div data-dialog-body className="flex-1 overflow-y-auto px-5 py-4">
            {children}
          </div>
          {footer ? (
            <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
          ) : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/* ------------------------------ Sheet / Drawer ----------------------------- */

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  side = "end",
  trigger,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: "start" | "end" | "bottom";
  trigger?: ReactNode;
}) {
  const t = useTranslations("common");
  const returnFocus = useReturnFocus();
  const position = {
    end: "deck-end inset-y-(--float-gap) end-(--float-gap) w-[calc(100vw-2*var(--float-gap))] max-w-md data-[state=closed]:animate-deck-out data-[state=open]:animate-deck-in",
    start:
      "deck-start inset-y-(--float-gap) start-(--float-gap) w-[calc(100vw-2*var(--float-gap))] max-w-xs data-[state=closed]:animate-deck-out data-[state=open]:animate-deck-in",
    bottom:
      "inset-x-(--float-gap) bottom-(--float-gap) max-h-[85dvh] data-[state=closed]:animate-fade-out data-[state=open]:animate-deck-up",
  }[side];
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <RDialog.Trigger asChild>{trigger}</RDialog.Trigger> : null}
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[3px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <RDialog.Content
          {...returnFocus}
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-elevated shadow-lg",
            position,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <RDialog.Title className="text-lg leading-6 font-semibold">{title}</RDialog.Title>
              <RDialog.Description className={description ? "mt-1 text-sm text-muted" : "sr-only"}>
                {description ?? (typeof title === "string" ? title : "")}
              </RDialog.Description>
            </div>
            <RDialog.Close
              className="-me-1.5 grid size-8 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground"
              aria-label={t("close")}
            >
              <X className="size-4" />
            </RDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-border px-5 py-3">{footer}</div> : null}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
export const Drawer = Sheet;

/* ----------------------------- Confirm dialog ----------------------------- */

export function ConfirmDialog({
  trigger,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  destructive = false,
  children,
  open: controlledOpen,
  onOpenChange,
}: {
  trigger?: ReactNode;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => Promise<boolean | void> | boolean | void;
  destructive?: boolean;
  children?: ReactNode;
  /** Pass both when a menu item opens the dialog, because the item is gone by then. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={open}
      onOpenChange={setOpen}
      size="sm"
      title={title}
      description={body}
      trigger={trigger}
      footer={
        <>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const result = await onConfirm();
                if (result !== false) setOpen(false);
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

/* ------------------------------ Dropdown menu ----------------------------- */

export type MenuItem =
  | {
      type?: "item";
      label: string;
      icon?: ReactNode;
      onSelect?: () => void;
      href?: string;
      newTab?: boolean;
      destructive?: boolean;
      disabled?: boolean;
      /** Shown only on phones, where the header has no room for the same control. */
      phoneOnly?: boolean;
    }
  | { type: "separator" }
  | { type: "label"; label: string };

const menuContentClass =
  "floating-pop z-50 min-w-48 overflow-hidden rounded-xl border border-border bg-surface-elevated p-1.5 text-sm shadow-lg";
const menuItemClass =
  "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 min-h-9 data-[highlighted]:bg-surface-muted [&_svg]:size-4 [&_svg]:text-muted";

export function DropdownMenu({
  trigger,
  items,
  align = "end",
  listStyle = false,
  dir,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  listStyle?: boolean;
  dir?: "ltr" | "rtl";
}) {
  return (
    <RDropdown.Root dir={dir}>
      <RDropdown.Trigger asChild>{trigger}</RDropdown.Trigger>
      <RDropdown.Portal>
        <RDropdown.Content
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cn(menuContentClass, listStyle && "platform-list-panel platform-list-menu")}
        >
          {items.map((item, i) => {
            if (item.type === "separator") return <RDropdown.Separator key={i} className="my-1 h-px bg-border" />;
            if (item.type === "label")
              return (
                <RDropdown.Label key={i} className="px-2 py-1.5 text-xs font-medium text-muted">
                  {item.label}
                </RDropdown.Label>
              );
            const content = (
              <>
                {listStyle && item.icon ? (
                  <span aria-hidden="true" className="platform-list-menu-icon">
                    {item.icon}
                  </span>
                ) : (
                  item.icon
                )}
                <span className="flex-1">{item.label}</span>
              </>
            );
            return (
              <RDropdown.Item
                key={i}
                disabled={item.disabled}
                onSelect={item.onSelect}
                asChild={Boolean(item.href)}
                className={cn(
                  menuItemClass,
                  item.destructive && "text-danger [&_svg]:text-danger",
                  item.phoneOnly && "sm:hidden",
                )}
              >
                {item.href ? (
                  <a
                    href={item.href}
                    target={item.newTab ? "_blank" : undefined}
                    rel={item.newTab ? "noopener noreferrer" : undefined}
                  >
                    {content}
                  </a>
                ) : (
                  content
                )}
              </RDropdown.Item>
            );
          })}
        </RDropdown.Content>
      </RDropdown.Portal>
    </RDropdown.Root>
  );
}

export function ContextMenu({ children, items }: { children: ReactNode; items: MenuItem[] }) {
  return (
    <RContextMenu.Root>
      <RContextMenu.Trigger asChild>{children}</RContextMenu.Trigger>
      <RContextMenu.Portal>
        <RContextMenu.Content className={menuContentClass}>
          {items.map((item, i) =>
            item.type === "separator" ? (
              <RContextMenu.Separator key={i} className="my-1 h-px bg-border" />
            ) : item.type === "label" ? (
              <RContextMenu.Label key={i} className="px-2 py-1.5 text-xs text-muted">
                {item.label}
              </RContextMenu.Label>
            ) : (
              <RContextMenu.Item
                key={i}
                onSelect={item.onSelect}
                disabled={item.disabled}
                className={cn(menuItemClass, item.destructive && "text-danger")}
              >
                {item.icon}
                {item.label}
              </RContextMenu.Item>
            ),
          )}
        </RContextMenu.Content>
      </RContextMenu.Portal>
    </RContextMenu.Root>
  );
}

/* -------------------------------- Tooltip --------------------------------- */

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RTooltip.Provider delayDuration={300}>{children}</RTooltip.Provider>;
}

export function Tooltip({
  content,
  children,
  side = "top",
  className,
}: {
  content: ReactNode;
  className?: string;
  children: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
}) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          side={side}
          sideOffset={6}
          className={cn("tooltip-pop z-50 max-w-xs rounded-lg px-3 py-2 text-xs font-medium shadow-lg", className)}
        >
          {content}
          <RTooltip.Arrow className="tooltip-arrow" width={12} height={6} />
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

/* -------------------------------- Popover --------------------------------- */

export function Popover({
  trigger,
  children,
  align = "start",
  className,
  label,
  open,
  onOpenChange,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  className?: string;
  label?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <RPopover.Root open={open} onOpenChange={onOpenChange}>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content
          aria-label={label}
          align={align}
          sideOffset={6}
          className={cn(
            "floating-pop z-50 rounded-xl border border-border bg-surface-elevated p-3 shadow-lg",
            className,
          )}
        >
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

/* --------------------------------- Tabs ----------------------------------- */

export function Tabs({
  tabs,
  defaultValue,
  className,
}: {
  tabs: { value: string; label: ReactNode; content: ReactNode }[];
  defaultValue?: string;
  className?: string;
}) {
  return (
    <RTabs.Root defaultValue={defaultValue ?? tabs[0]?.value} className={className}>
      <RTabs.List className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <RTabs.Trigger
            key={t.value}
            value={t.value}
            className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-sm whitespace-nowrap text-muted hover:text-foreground data-[state=active]:border-action data-[state=active]:font-semibold data-[state=active]:text-foreground"
          >
            {t.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {tabs.map((t) => (
        <RTabs.Content key={t.value} value={t.value} className="focus-visible:outline-none">
          {t.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}

/* ------------------------------- Accordion -------------------------------- */

export function Accordion({
  items,
  ...props
}: Omit<ComponentProps<typeof RAccordion.Root>, "type" | "children"> & {
  items: { value: string; title: ReactNode; content: ReactNode }[];
}) {
  return (
    <RAccordion.Root
      type="multiple"
      className="divide-y divide-border rounded-lg border border-border"
      {...(props as object)}
    >
      {items.map((item) => (
        <RAccordion.Item key={item.value} value={item.value}>
          <RAccordion.Header>
            <RAccordion.Trigger className="flex w-full items-center justify-between px-4 py-3 text-start text-sm font-medium hover:bg-surface-muted [&[data-state=open]>svg]:rotate-180">
              {item.title}
              <svg
                className="size-4 text-muted transition-transform"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </RAccordion.Trigger>
          </RAccordion.Header>
          <RAccordion.Content className="px-4 pb-4 text-sm text-muted">{item.content}</RAccordion.Content>
        </RAccordion.Item>
      ))}
    </RAccordion.Root>
  );
}
