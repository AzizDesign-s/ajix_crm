"use client";

import { ChevronRight, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAppearancePreference } from "@/components/appearance-preferences-runtime";
import { Falcon, type FalconMood } from "@/components/motion/falcon";
import { buttonClass } from "@/components/ui/button";
import { Link, usePathname } from "@/i18n/navigation";
import { firstName } from "@/lib/first-name";
import { WORK_SAVED } from "@/hooks/use-action";
import { cn } from "@/lib/utils";
import { notificationText } from "@/features/shell/notification-title";
import { factsForPage, guideBriefSchema, guideStep, newsArrived, type GuideBrief, type GuideFact } from "./guide-model";

const REFRESH_MS = 60_000;
const SPEAK_MS = 9_000;
const SEEN = "ajix-guide-greeted";

type Guide = {
  brief: GuideBrief | null;
  /** The newest unread count: the page's own, until the falcon has looked again since. */
  unread: number;
  facts: GuideFact[];
  firstName: string;
  /** Changes when the falcon should act, with what it should do. */
  cue: { id: number; mood: FalconMood };
  hidden: boolean;
  hide: () => void;
};
const GuideContext = createContext<Guide | null>(null);
export const useGuide = () => useContext(GuideContext);

/** Keeps the falcon informed: on arrival, when the unread count changes, and once a minute while the page is being looked at. */
export function GuideProvider({
  portal,
  name,
  unread,
  children,
}: {
  portal: "workspace" | "platform";
  name: string;
  /** Unread notices as the server counted them for this page. */
  unread: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [preference, setPreference] = useAppearancePreference("guide");
  const hidden = preference === "hidden";
  const [brief, setBrief] = useState<GuideBrief | null>(null);
  const [readFor, setReadFor] = useState(-1);
  const [cue, setCue] = useState<Guide["cue"]>({ id: 0, mood: "greet" });
  const latest = useRef<GuideBrief | null>(null);
  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const response = await fetch("/api/guide?portal=" + portal, { signal });
        if (!response.ok) return;
        const parsed = guideBriefSchema.safeParse(((await response.json()) as { data?: unknown }).data);
        if (!parsed.success || signal.aborted) return;
        const news = newsArrived(latest.current, parsed.data);
        latest.current = parsed.data;
        setBrief(parsed.data);
        setReadFor(unread);
        if (news) setCue((current) => ({ id: current.id + 1, mood: "dance" }));
      } catch {
        // Offline or leaving the page: the falcon keeps what it last knew.
      }
    },
    [portal, unread],
  );
  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();
    const first = setTimeout(() => void load(controller.signal), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load(controller.signal);
    }, REFRESH_MS);
    return () => {
      controller.abort();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [hidden, load]);
  // Finished work must not be offered again: look once more right after something was saved.
  useEffect(() => {
    if (hidden) return;
    const controller = new AbortController();
    const again = () => void load(controller.signal);
    window.addEventListener(WORK_SAVED, again);
    return () => {
      controller.abort();
      window.removeEventListener(WORK_SAVED, again);
    };
  }, [hidden, load]);
  const value = useMemo<Guide>(
    () => ({
      brief,
      unread: brief && readFor === unread ? brief.unread : unread,
      facts: factsForPage(brief?.facts ?? [], pathname),
      firstName: firstName(name),
      cue,
      hidden,
      hide: () => setPreference("hidden"),
    }),
    [brief, cue, hidden, name, pathname, readFor, setPreference, unread],
  );
  return <GuideContext.Provider value={value}>{children}</GuideContext.Provider>;
}

/** The message itself, one matter at a time. */
function GuideMessage({ guide, className }: { guide: Guide; className?: string }) {
  const t = useTranslations("guide");
  const [index, setIndex] = useState(0);
  const { facts } = guide;
  const locale = useLocale();
  const pathname = usePathname();
  const current = facts[index % Math.max(1, facts.length)];
  const step = current ? guideStep(current, pathname) : null;
  const words = step?.next
    ? t("nextTask", { task: current!.next!.text })
    : notificationText(current?.text ?? null, locale);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      <p className="min-w-0 flex-1 basis-40 text-13 leading-5" aria-live="polite">
        {current ? (
          <>
            <span className="font-semibold">
              {t(`facts.${current.kind}`, { count: current.count, plus: current.more ? "+" : "" })}
            </span>
            {words ? <span className="block [overflow-wrap:anywhere] text-muted">{words}</span> : null}
          </>
        ) : (
          t(guide.brief ? "clear" : "checking")
        )}
      </p>
      {current ? (
        <span className="flex items-center gap-1">
          {step ? (
            <Link href={step.href} className={buttonClass("outline", "xs")}>
              {t(step.next ? "openNext" : `open.${current.kind}`)}
            </Link>
          ) : null}
          {facts.length > 1 ? (
            <button
              type="button"
              className={buttonClass("ghost", "xs")}
              aria-label={t("next", { position: (index % facts.length) + 1, total: facts.length })}
              onClick={() => setIndex((index % facts.length) + 1)}
            >
              <span aria-hidden className="tabular-nums">
                {(index % facts.length) + 1}/{facts.length}
              </span>
              <ChevronRight aria-hidden className="rtl:rotate-180" />
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/** The falcon of a home banner. It greets, then speaks from the banner itself. */
export function HeroFalcon({ className }: { className?: string }) {
  const guide = useGuide();
  return <Falcon className={className} mood={guide?.cue.mood ?? "greet"} cue={guide?.cue.id} />;
}
export function HeroGuideNote() {
  const guide = useGuide();
  if (!guide || guide.hidden) return null;
  return <GuideMessage guide={guide} className="hero-note mt-2 w-fit max-w-full" />;
}

/** Someone filling in a form is left alone: the falcon waits until it is asked. */
const formOpen = () => Boolean(document.querySelector("#main :is(form textarea, .action-dock, [data-save-bar])"));

/** The same falcon on every other page, in the top bar so it never lies over the work. */
export function FloatingGuide() {
  const t = useTranslations("guide");
  const guide = useGuide();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(false);
  const ready = Boolean(guide?.brief && guide.facts.length);
  const cueId = guide?.cue.id ?? 0;
  const roomy = () => matchMedia("(min-width: 64rem)").matches;

  // Says hello once per visit, then speaks up only when something new arrives.
  useEffect(() => {
    if (!ready || !roomy()) return;
    try {
      if (sessionStorage.getItem(SEEN) && cueId === 0) return;
      sessionStorage.setItem(SEEN, "1");
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      if (!formOpen()) setOpen(true);
    }, 600);
    return () => clearTimeout(timer);
  }, [ready, cueId]);
  // The next page starts with it closed.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open || held) return;
    const timer = setTimeout(() => setOpen(false), SPEAK_MS);
    return () => clearTimeout(timer);
  }, [open, held]);

  if (!guide || guide.hidden) return null;
  const waiting = guide.facts.length;
  return (
    <section
      className="floating-guide"
      aria-label={t("label")}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {open ? (
        <div id="ajix-guide-message" className="guide-bubble">
          <div className="mb-1 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted">
              {guide.firstName ? t("hello", { name: guide.firstName }) : t("label")}
            </p>
            <button
              type="button"
              className="-me-1 grid size-6 cursor-pointer place-items-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground"
              aria-label={t("close")}
              onClick={() => setOpen(false)}
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </div>
          <GuideMessage guide={guide} />
          <button
            type="button"
            className="mt-2 cursor-pointer text-xs text-muted underline-offset-2 hover:underline"
            onClick={guide.hide}
          >
            {t("hide")}
          </button>
        </div>
      ) : null}
      <button
        type="button"
        className="guide-perch"
        aria-expanded={open}
        aria-controls={open ? "ajix-guide-message" : undefined}
        aria-label={waiting ? t("openWaiting", { count: waiting }) : t("openClear")}
        onClick={() => setOpen((value) => !value)}
      >
        <Falcon
          key={pathname}
          className="size-full"
          mood={cueId > 0 ? guide.cue.mood : waiting ? "greet" : "done"}
          cue={cueId}
        />
        {waiting ? <span aria-hidden className="guide-count" data-count={waiting} /> : null}
      </button>
    </section>
  );
}
