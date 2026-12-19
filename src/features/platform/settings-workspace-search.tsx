"use client";

import { Search, X } from "lucide-react";
import { useId, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { filterSettingsWorkspace, settingsWorkspaceCopy, type SettingsWorkspaceLink } from "./settings-workspace-model";

export function SettingsWorkspaceSearch({ locale, links }: { locale: string; links: SettingsWorkspaceLink[] }) {
  const c = settingsWorkspaceCopy(locale);
  const id = useId();
  const router = useRouter();
  const [term, setTerm] = useState("");
  const results = filterSettingsWorkspace(links, term).slice(0, 10);

  return (
    <div className="relative w-full sm:max-w-[20rem]">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (results[0]) {
            router.push(results[0].href);
            setTerm("");
          }
        }}
      >
        <label htmlFor={id} className="sr-only">
          {c.search}
        </label>
        <Search aria-hidden className="pointer-events-none absolute start-3 top-3 size-4 text-muted" />
        <input
          id={id}
          type="search"
          dir="auto"
          value={term}
          placeholder={c.search}
          autoComplete="off"
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setTerm("");
          }}
          className="h-10 w-full rounded-lg border border-border bg-surface ps-9 pe-9 text-sm text-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {term ? (
          <button
            type="button"
            aria-label={c.clear}
            className="absolute end-1 top-1 grid size-8 place-items-center rounded-md text-muted hover:bg-surface-muted"
            onClick={() => setTerm("")}
          >
            <X aria-hidden className="size-4" />
          </button>
        ) : null}
      </form>
      {term.trim() ? (
        <div className="absolute inset-x-0 top-full z-20 mt-2 rounded-lg border border-border bg-surface p-1.5 shadow-lg">
          {results.length ? (
            <ul>
              {results.map((entry) => (
                <li key={entry.key}>
                  <Link
                    href={entry.href}
                    className="block rounded-md px-3 py-2 text-sm text-foreground hover:bg-surface-muted"
                    onClick={() => setTerm("")}
                  >
                    {entry.label}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p role="status" className="px-3 py-2 text-sm text-muted">
              {c.noMatches}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
