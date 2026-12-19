"use client";

import { Pause, Play } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import s from "./auth-split-frame.module.css";

export function AuthProductPanel({
  brand,
  badge,
  title,
  description,
  highlights,
  pauseLabel,
  resumeLabel,
}: {
  brand: ReactNode;
  badge: string;
  title: string;
  description: string;
  highlights: readonly { title: string; description: string }[];
  pauseLabel: string;
  resumeLabel: string;
}) {
  const id = useId();
  const [paused, setPaused] = useState(false);
  return (
    <aside className={s.productPane} aria-labelledby={id} data-paused={paused}>
      <div className={s.gradient} aria-hidden="true" />
      <div className={s.panelTop}>
        <div className={s.brand}>{brand}</div>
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
      <div className={s.details}>
        <p className={s.version}>{badge}</p>
        <h2 className={s.title} id={id}>
          {title}
        </h2>
        <p className={s.intro}>{description}</p>
        <ul className={s.highlights}>
          {highlights.map((item, index) => (
            <li className={s.highlight} key={item.title}>
              <span className={s.index} aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <p className={s.highlightTitle}>{item.title}</p>
                <p className={s.highlightCopy}>{item.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
