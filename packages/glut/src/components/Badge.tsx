import type { ComponentProps } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import type { KindMark } from "./Emblem.tsx";

export interface BadgeProps extends ComponentProps<"span"> {
  /** Without a tone the badge is neutral. */
  tone?: "ok" | "warn" | "danger" | "info" | "brand";
  /** What kind of thing it is instead of a state: rounder, with the icon and color of the kind. */
  kind?: KindMark;
  /** The value that matters right now, marked with the square of the brand. */
  live?: boolean;
}

/** A state or a kind as a word. */
export function Badge({ tone, kind, live, className, children, ...props }: BadgeProps) {
  return (
    <span
      className={classes("g-badge", kind && "g-badge--kind", accentClass(kind?.accent), tone && `g-badge--${tone}`, live && "g-badge--live", className)}
      {...props}
    >
      {kind?.icon}
      {children}
    </span>
  );
}
