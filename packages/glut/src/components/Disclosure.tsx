import type { ComponentProps, ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { Emblem, type KindMark } from "./Emblem.tsx";

export interface DisclosureProps extends ComponentProps<"details"> {
  summary: ReactNode;
  /** What kind of thing it holds, for entries of different kinds. */
  kind?: KindMark;
  /** Without the padding around the content, for content that brings its own. */
  bare?: boolean;
}

/** Details that open on request. */
export function Disclosure({ summary, kind, bare, className, children, ...props }: DisclosureProps) {
  return (
    <details className={classes("g-disclosure", kind && "g-disclosure--accent", accentClass(kind?.accent), className)} {...props}>
      <summary>
        {kind && <Emblem {...kind} small />}
        {summary}
      </summary>
      {bare ? children : <div className="g-disclosure__body">{children}</div>}
    </details>
  );
}
