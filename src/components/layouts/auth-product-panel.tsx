"use client";

import { Pause, Play } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import s from "./auth-split-frame.module.css";

export function AuthProductPanel({
  palette = "blue",
  companion,
  brand,
  badge,
  eyebrow,
  title,
  accent,
  description,
  highlights,
  pauseLabel,
  resumeLabel,
}: {
  palette?: "blue" | "violet" | "amber";
  companion?: ReactNode;
  brand: ReactNode;
  badge: string;
  eyebrow: string;
  title: string;
  accent: string;
  description: string;
  highlights: readonly { title: string; description: string }[];
  pauseLabel: string;
  resumeLabel: string;
}) {
  const id = useId();
  const [paused, setPaused] = useState(false);
  return (
    <aside className={s.productPane} aria-labelledby={id} data-paused={paused} data-palette={palette}>
      <div className={s.art} aria-hidden="true">
        <div className={s.glow} />
        <svg viewBox="0 0 960 680" role="presentation" focusable="false" className={s.chart}>
          <path
            className={s.graphGrid}
            d="M46 522h876M46 429h876M46 336h876M46 243h876M46 150h876M153 104v477M322 104v477M491 104v477M660 104v477M829 104v477"
          />
          <path
            className={s.graphArea}
            d="M0 536C128 536 147 488 231 457S355 486 432 386 528 400 592 311 654 333 723 233 805 267 845 180 899 165 960 89V680H0Z"
          />
          <path
            className={s.graphLine}
            d="M0 536C128 536 147 488 231 457S355 486 432 386 528 400 592 311 654 333 723 233 805 267 845 180 899 165 960 89"
          />
          <circle className={s.graphNode} cx="231" cy="457" r="5" />
          <circle className={s.graphNode} cx="723" cy="233" r="6" />
          <circle className={s.graphNode} cx="845" cy="180" r="6" />
        </svg>
        <div className={s.trail} />
      </div>
      <div className={s.panelTop}>
        <div className={s.brand}>{brand}</div>
        <div className={s.panelActions}>
          <span className={s.badge}>{badge}</span>
          <button
            className={s.motionToggle}
            type="button"
            onClick={() => setPaused(!paused)}
            title={paused ? resumeLabel : pauseLabel}
            aria-label={paused ? resumeLabel : pauseLabel}
          >
            {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {companion}
      <div className={s.details}>
        <p className={s.eyebrow}>{eyebrow}</p>
        <h2 className={s.title} id={id}>
          {title}
          <span>{accent}</span>
        </h2>
        <p className={s.intro}>{description}</p>
        <ul className={s.highlights}>
          {highlights.map((item) => (
            <li className={s.highlight} key={item.title} title={item.description}>
              {item.title}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
