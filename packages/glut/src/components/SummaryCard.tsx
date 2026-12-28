import type { ComponentProps, ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { Emblem, type KindMark } from "./Emblem.tsx";

/** Cards side by side, as many as fit. */
export function SummaryGrid({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={classes("g-summaries", className)} {...props} />;
}

export interface SummaryCardProps {
  title: string;
  /** What kind of thing it is. Cards of different kinds next to each other are told apart by it. */
  kind?: KindMark;
  /** The state as a `Badge`. */
  badge?: ReactNode;
  /** One line below the title. */
  detail?: ReactNode;
  /** Few numbers that say how far it is. */
  figures?: { label: string; value: number | string }[];
  /** A small picture of the state, such as a `ShareBar` or `StepBar`. */
  children?: ReactNode;
  /** Opens what the card stands for. The whole card reacts to the click. */
  onOpen: () => void;
}

/** Something with a page of its own, in short: a board, a report, a machine. */
export function SummaryCard({ title, kind, badge, detail, figures = [], children, onOpen }: SummaryCardProps) {
  return (
    <li className={classes("g-summary", kind && "g-summary--accent", accentClass(kind?.accent))}>
      <div className="g-summary__head">
        {kind && <Emblem {...kind} small />}
        <button type="button" className="g-summary__title" onClick={onOpen}>
          {title}
        </button>
        {badge}
      </div>
      {detail && <span className="g-summary__detail">{detail}</span>}
      {children}
      {figures.length > 0 && (
        <dl className="g-summary__figures">
          {figures.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}
