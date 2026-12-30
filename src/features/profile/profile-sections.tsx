"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Section = { id: string; title: string; icon: ReactNode; content: ReactNode };

/**
 * The profile, one section at a time. Every section stays on the page, so half-typed changes survive a visit to
 * another one, and a link such as /app/profile#security opens the right section.
 */
export function ProfileSections({ label, items }: { label: string; items: Section[] }) {
  const [current, setCurrent] = useState(items[0]?.id);
  useEffect(() => {
    const open = () => {
      const target = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
      const section = target?.closest<HTMLElement>("[data-profile-section]")?.dataset.profileSection;
      if (section) setCurrent(section);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:gap-8">
      <nav aria-label={label} className="min-w-0 lg:sticky lg:top-24">
        <ul className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1.5 lg:flex-col">
          {items.map((item) => (
            <li key={item.id} className="max-lg:grow">
              <a
                href={"#" + item.id}
                aria-current={item.id === current ? "page" : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  window.history.replaceState(null, "", "#" + item.id);
                  setCurrent(item.id);
                }}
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
      <div className="min-w-0">
        {items.map((item) => (
          <section
            key={item.id}
            id={item.id}
            data-profile-section={item.id}
            hidden={item.id !== current}
            className="scroll-mt-24"
          >
            {item.content}
          </section>
        ))}
      </div>
    </div>
  );
}
