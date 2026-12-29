import type { ComponentProps, ReactNode } from "react";
import { classes } from "../classes.ts";

/** What happens one after the other, along a line: milestones, versions, appointments. */
export function Timeline({ className, ...props }: ComponentProps<"ol">) {
  return <ol className={classes("g-timeline", className)} {...props} />;
}

export interface TimelineEntryProps {
  title: string;
  /** When it is, in short words. An entry without a time says so, such as "No date". */
  time: ReactNode;
  /** The time for programs, as in `<time dateTime>`. */
  dateTime?: string;
  /** Without a state it is still to come. The mark only repeats it: say it in a `badge`, too. */
  state?: "done" | "current" | "late";
  /** The state as a `Badge`. */
  badge?: ReactNode;
  description?: ReactNode;
  /** Below the description, for example a `ShareBar`. */
  children?: ReactNode;
  /** Opens what the entry stands for; then the title is a button. */
  onOpen?: () => void;
}

export function TimelineEntry(props: TimelineEntryProps) {
  const { title, time, dateTime, state, badge, description, children, onOpen } = props;
  return (
    <li className={classes("g-timeline__entry", state && `g-timeline__entry--${state}`)}>
      {dateTime ? (
        <time className="g-timeline__time" dateTime={dateTime}>
          {time}
        </time>
      ) : (
        <span className="g-timeline__time">{time}</span>
      )}
      <div className="g-timeline__body">
        <div className="g-timeline__head">
          {onOpen ? (
            <button type="button" className="g-timeline__title" onClick={onOpen}>
              {title}
            </button>
          ) : (
            <strong className="g-timeline__title">{title}</strong>
          )}
          {badge}
        </div>
        {description && <p className="g-timeline__text">{description}</p>}
        {children}
      </div>
    </li>
  );
}
