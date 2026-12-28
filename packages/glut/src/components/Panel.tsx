import type { ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { Emblem, type KindMark } from "./Emblem.tsx";

export interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  /** Buttons or a `Segment` next to the title. */
  actions?: ReactNode;
  /** What kind of thing it is about: colors the head and puts the emblem next to the title. */
  kind?: KindMark;
  /** Source and date of the data. */
  footer?: ReactNode;
  /** With a smaller title, for the parts of a page that has a title itself. */
  small?: boolean;
  className?: string;
  children: ReactNode;
}

/** A block of content on the page. */
export function Panel({ title, subtitle, actions, kind, footer, small, className, children }: PanelProps) {
  const Title = small ? "h3" : "h2";
  return (
    <section className={classes("g-panel", small && "g-panel--sm", kind && "g-panel--accent", accentClass(kind?.accent), className)}>
      {(title || actions) && (
        <div className="g-panel__head">
          <div className="g-panel__name">
            {kind && <Emblem {...kind} small={small} />}
            <div>
              {title && <Title className="g-panel__title">{title}</Title>}
              {subtitle && <p className="g-panel__sub">{subtitle}</p>}
            </div>
          </div>
          {actions}
        </div>
      )}
      {children}
      {footer && <div className="g-panel__foot">{footer}</div>}
    </section>
  );
}
