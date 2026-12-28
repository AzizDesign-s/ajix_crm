"use client";

import { useAnimate, useReducedMotionConfig } from "motion/react";
import { useCallback, useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

export type FalconMood = "greet" | "search" | "alert" | "done" | "dance";

/**
 * The AJIX falcon, drawn for this product. It plays one short scene and rests, and plays again when
 * someone points at it. It is decoration: the words beside it always carry the message.
 */
export function Falcon({
  mood = "greet",
  cue,
  className,
}: {
  mood?: FalconMood;
  /** Change it to make the falcon act again without the pointer. */
  cue?: number;
  className?: string;
}) {
  const [scope, animate] = useAnimate<SVGSVGElement>();
  const still = useReducedMotionConfig();
  const busy = useRef(false);
  const id = useId();
  const play = useCallback(async () => {
    if (still || busy.current || !scope.current) return;
    busy.current = true;
    const part = (name: string) => "[data-part='" + name + "']";
    const blink = animate(
      part("eyes"),
      { scaleY: [1, 0.1, 1, 1, 0.1, 1] },
      { duration: 2.2, times: [0, 0.05, 0.1, 0.7, 0.75, 0.8] },
    );
    const scene =
      mood === "search"
        ? [
            animate(part("head"), { rotate: [0, -9, -9, 10, 10, 0] }, { duration: 2.8, ease: "easeInOut" }),
            animate(
              part("glass"),
              { x: [0, -5, -5, 6, 6, 0], rotate: [0, -8, -8, 8, 8, 0] },
              { duration: 2.8, ease: "easeInOut" },
            ),
          ]
        : mood === "alert"
          ? [
              animate(part("head"), { rotate: [0, -6, 6, -4, 4, 0] }, { duration: 0.9 }),
              animate(part("wing"), { rotate: [0, -40, 0, -40, 0] }, { duration: 1.1 }),
            ]
          : mood === "dance"
            ? [
                animate(
                  part("bird"),
                  { x: [0, -8, 8, -8, 8, 0], y: [0, -7, 0, -7, 0, 0], rotate: [0, -8, 8, -8, 8, 0] },
                  { duration: 3.2, ease: "easeInOut" },
                ),
                animate(part("wing"), { rotate: [0, -110, -30, -110, -30, 0] }, { duration: 3.2, ease: "easeInOut" }),
                animate(part("head"), { rotate: [0, 9, -9, 9, -9, 0] }, { duration: 3.2, ease: "easeInOut" }),
              ]
            : mood === "done"
              ? [
                  animate(part("bird"), { y: [0, -9, 0, -5, 0] }, { duration: 1.3, ease: "easeInOut" }),
                  animate(part("wing"), { rotate: [0, -100, 0, -80, 0] }, { duration: 1.3, ease: "easeInOut" }),
                ]
              : [
                  animate(part("bird"), { y: [7, -3, 0] }, { duration: 0.8, ease: "easeOut" }),
                  animate(
                    part("wing"),
                    { rotate: [0, -118, -88, -118, -88, -118, 0] },
                    { duration: 2.2, ease: "easeInOut" },
                  ),
                  animate(part("head"), { rotate: [0, 6, 0, 6, 0] }, { duration: 2.2, ease: "easeInOut" }),
                ];
    await Promise.all([blink, ...scene]);
    busy.current = false;
  }, [animate, mood, scope, still]);
  useEffect(() => {
    void play();
  }, [play, cue]);
  // The animation engine measures from each part's own box, so the joints are given as percentages of it.
  const pivot = (origin: string) => ({ transformBox: "fill-box", transformOrigin: origin }) as const;
  return (
    <svg
      ref={scope}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
      data-falcon={mood}
      onPointerEnter={() => void play()}
      className={cn("falcon size-24 shrink-0", className)}
    >
      <defs>
        <linearGradient id={id + "body"} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--falcon-light)" />
          <stop offset="1" stopColor="var(--falcon-deep)" />
        </linearGradient>
        <linearGradient id={id + "gold"} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--falcon-gold-light)" />
          <stop offset="1" stopColor="var(--falcon-gold)" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="112" rx="27" ry="4" fill="var(--falcon-shadow)" />
      <g data-part="bird">
        <path d="M44 92 36 113l13-5 7 5 4-17Z" fill="var(--falcon-deep)" />
        <path
          d="M60 44c22 0 31 17 28 37-2 16-13 26-28 26S34 97 32 81c-3-20 6-37 28-37Z"
          fill={"url(#" + id + "body)"}
        />
        <path d="M60 58c12 0 17 10 16 24-1 13-7 21-16 21s-15-8-16-21c-1-14 4-24 16-24Z" fill="var(--falcon-chest)" />
        <path
          d="m52 73 4 4 4-4m4 0 4 4 4-4M48 84l4 4 4-4m4 0 4 4 4-4M54 95l4 4 4-4"
          fill="none"
          stroke="var(--falcon-deep)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity=".55"
        />
        <path d="M36 62c-9 9-12 24-7 38 8-6 13-17 13-30Z" fill="var(--falcon-deep)" />
        <g data-part="wing" style={pivot("22% 8%")}>
          <path d="M83 60c11 8 15 24 10 41-9-6-15-17-15-31Z" fill={"url(#" + id + "body)"} />
          <path
            d="M84 72c4 6 6 13 6 20"
            fill="none"
            stroke={"url(#" + id + "gold)"}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M51 106v5m-4 0h8m14-5v5m-4 0h8"
          stroke={"url(#" + id + "gold)"}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <g data-part="head" style={pivot("50% 88%")}>
          <path d="M60 11c17 0 27 11 27 26S76 62 60 62 33 52 33 37s10-26 27-26Z" fill={"url(#" + id + "body)"} />
          <path
            d="M60 25c5-6 21-4 22 10 1 13-10 22-22 23-12-1-23-10-22-23 1-14 17-16 22-10Z"
            fill="var(--falcon-chest)"
          />
          <path d="M42 44c0 7 2 11 5 14 1-5 1-9 0-14Zm36 0c0 7-2 11-5 14-1-5-1-9 0-14Z" fill="var(--falcon-deep)" />
          <path d="m53 12 7-8 3 8Z" fill={"url(#" + id + "gold)"} />
          <g data-part="eyes" style={pivot("50% 50%")}>
            <circle cx="49" cy="37" r="7" fill={"url(#" + id + "gold)"} />
            <circle cx="71" cy="37" r="7" fill={"url(#" + id + "gold)"} />
            <circle cx="49.6" cy="37" r="4.4" fill="#071230" />
            <circle cx="70.4" cy="37" r="4.4" fill="#071230" />
            <circle cx="51.4" cy="35.2" r="1.5" fill="#fff" />
            <circle cx="72.2" cy="35.2" r="1.5" fill="#fff" />
          </g>
          <path d="M60 40c5 0 7 3 6 6-1 4-4 5-6 10-2-5-5-6-6-10-1-3 1-6 6-6Z" fill={"url(#" + id + "gold)"} />
        </g>
        {mood === "search" ? (
          <g data-part="glass" style={pivot("40% 40%")}>
            <path d="m94 85 9 10" stroke={"url(#" + id + "gold)"} strokeWidth="5" strokeLinecap="round" />
            <circle
              cx="87"
              cy="77"
              r="10.5"
              fill="rgb(125 178 255 / .28)"
              stroke={"url(#" + id + "gold)"}
              strokeWidth="3.5"
            />
          </g>
        ) : null}
      </g>
    </svg>
  );
}
