"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The menu beside the profile. It shows which section you are in and brings a linked section into view. */
export function ProfileSections({
  label,
  items,
}: {
  label: string;
  items: { id: string; title: string; icon: ReactNode }[];
}) {
  const [current, setCurrent] = useState(items[0]?.id);
  useEffect(() => {
    // The sections can arrive after the browser already looked for the linked one.
    if (window.scrollY === 0 && window.location.hash)
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  const ids = items.map((item) => item.id).join(" ");
  useEffect(() => {
    let queued = 0;
    const update = () => {
      cancelAnimationFrame(queued);
      queued = requestAnimationFrame(() => {
        const list = ids.split(" ");
        const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
        const passed = list.filter(
          (id) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 160,
        );
        setCurrent(atEnd && window.scrollY > 0 ? list.at(-1) : (passed.at(-1) ?? list[0]));
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      cancelAnimationFrame(queued);
      window.removeEventListener("scroll", update);
    };
  }, [ids]);
  return (
    <nav aria-label={label} className="min-w-0 lg:sticky lg:top-24">
      <ul className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1.5 lg:flex-col">
        {items.map((item) => (
          <li key={item.id} className="max-lg:grow">
            <a
              href={"#" + item.id}
              aria-current={item.id === current ? "location" : undefined}
              className={cn(
                "flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-surface-muted hover:text-foreground [&_svg]:size-4 [&_svg]:shrink-0",
                item.id === current ? "bg-primary-soft text-primary-soft-foreground" : "text-muted",
              )}
            >
              {item.icon}
              {item.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
