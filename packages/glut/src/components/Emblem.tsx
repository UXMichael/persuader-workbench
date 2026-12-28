import type { ReactNode } from "react";
import { accentClass, type Accent } from "../accent.ts";
import { classes } from "../classes.ts";

export interface EmblemProps {
  accent: Accent;
  /** An `Icon`. */
  icon: ReactNode;
  /** 28 px instead of 40, for cards and lists. */
  small?: boolean;
  /** For who acts, such as people and agents; what they work on is square. */
  round?: boolean;
}

/** Shows at a glance what kind of thing something is. Decorative: the kind also stands there as a word. */
export function Emblem({ accent, icon, small, round }: EmblemProps) {
  return (
    <span
      className={classes("g-emblem", accentClass(accent), small && "g-emblem--sm", round && "g-emblem--round")}
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

/** What kind of thing a card, a panel or a badge is about. An application defines each of its kinds once. */
export interface KindMark {
  accent: Accent;
  /** An `Icon`. */
  icon: ReactNode;
  /** See `EmblemProps`. */
  round?: boolean;
}
