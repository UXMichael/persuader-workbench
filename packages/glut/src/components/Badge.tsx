import type { ComponentProps, ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import type { KindMark } from "./Emblem.tsx";
import { ClockIcon, CrossIcon, DoneIcon, InstalledIcon, PauseIcon, StartedIcon, WarningIcon } from "./Icon.tsx";

type Tone = "ok" | "warn" | "danger" | "info" | "brand";

const STATES = {
  done: { tone: "ok", icon: <DoneIcon /> },
  installed: { tone: "ok", icon: <InstalledIcon /> },
  started: { tone: "info", icon: <StartedIcon /> },
  running: { tone: "info", icon: undefined },
  planned: { tone: undefined, icon: <ClockIcon /> },
  paused: { tone: undefined, icon: <PauseIcon /> },
  incomplete: { tone: "warn", icon: <WarningIcon /> },
  failed: { tone: "danger", icon: <CrossIcon /> },
} satisfies Record<string, { tone: Tone | undefined; icon: ReactNode }>;

/** A state that looks the same in every application. */
export type BadgeState = keyof typeof STATES;

export interface BadgeProps extends ComponentProps<"span"> {
  /** Without a tone the badge is neutral. */
  tone?: Tone;
  /**
   * A common state with its color and icon; `running` has a turning ring. The word is still the text of the badge.
   * `started` has no result yet, `incomplete` succeeded only in part. For other states use `tone`, which shows a dot.
   */
  state?: BadgeState;
  /** 18, 22, 28 or 36 px high, to go with a `Button` of the same size. */
  size?: "sm" | "md" | "lg" | "xl";
  /** A property of the content instead of a state, such as "read-only": only a border, without color or dot. */
  outline?: boolean;
  /** What kind of thing it is instead of a state: rounder, with the icon and color of the kind. */
  kind?: KindMark;
  /** The value that matters right now, marked with the square of the brand. */
  live?: boolean;
}

/** A state, a property or a kind as a word. */
export function Badge({ state, tone, size = "md", outline, kind, live, className, children, ...props }: BadgeProps) {
  const known = state && STATES[state];
  const color = tone ?? known?.tone;
  return (
    <span
      className={classes(
        "g-badge",
        kind && "g-badge--kind",
        accentClass(kind?.accent),
        color && `g-badge--${color}`,
        known?.icon && "g-badge--icon",
        state === "running" && "g-badge--busy",
        outline && "g-badge--outline",
        live && "g-badge--live",
        size !== "md" && `g-badge--${size}`,
        className,
      )}
      {...props}
    >
      {known?.icon ?? kind?.icon}
      {children}
    </span>
  );
}
