import { classes } from "../classes.ts";
import type { BadgeProps } from "./Badge.tsx";

export interface Share {
  label: string;
  value: number;
  tone?: BadgeProps["tone"];
}

/** How a whole is divided, as one bar: work by its state, storage by its use. Nothing when all parts are zero. */
export function ShareBar({ parts }: { parts: readonly Share[] }) {
  const shown = parts.filter(({ value }) => value > 0);
  if (shown.length === 0) return null;
  return (
    <div className="g-shares" role="img" aria-label={shown.map(({ label, value }) => `${label} ${value}`).join(", ")}>
      {shown.map(({ label, value, tone }) => (
        <span
          key={label}
          className={classes(tone && `g-shares__part--${tone}`)}
          style={{ flexGrow: value }}
          title={`${label} ${value}`}
        />
      ))}
    </div>
  );
}

export interface StepBarProps {
  /** The name of the current step and what else is worth a word. */
  label: string;
  /** How many steps there are. */
  steps: number;
  /** Counted from 0; the number of steps when all are done. */
  current: number;
}

/** How far something is in a few fixed steps, for a card. A page has the `Stepper`. */
export function StepBar({ label, steps, current }: StepBarProps) {
  return (
    <div className="g-steps">
      <div className="g-steps__bar" aria-hidden="true">
        {Array.from({ length: steps }, (_, index) => (
          <span key={index} className={index < current ? "done" : index === current ? "current" : undefined} />
        ))}
      </div>
      <span>{label}</span>
    </div>
  );
}
