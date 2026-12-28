import { useId, type ComponentProps, type ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { Emblem, type KindMark } from "./Emblem.tsx";

export interface EntryListProps extends ComponentProps<"ul"> {
  /** Each entry as a card of its own, for things that contain others. */
  cards?: boolean;
}

/** Things to manage one by one, such as extensions, accounts or devices. */
export function EntryList({ cards, className, ...props }: EntryListProps) {
  return <ul className={classes("g-entries", cards && "g-entries--cards", className)} {...props} />;
}

export interface EntryProps extends Omit<ComponentProps<"li">, "title"> {
  title: string;
  /** What kind of thing it is, shown by its emblem. */
  kind?: KindMark;
  /** Next to the title, for example a version. */
  meta?: ReactNode;
  /** The state as one or more `Badge`. */
  badges?: ReactNode;
  description?: ReactNode;
  /** Small buttons. Their names should contain the title. */
  actions?: ReactNode;
  /** Details below, usually a `Disclosure`. */
  children?: ReactNode;
}

export function Entry(props: EntryProps) {
  const { title, kind, meta, badges, description, actions, children, className, ...rest } = props;
  const id = useId();
  return (
    <li className={classes("g-entry", accentClass(kind?.accent), className)} aria-labelledby={id} {...rest}>
      <div className="g-entry__head">
        <div className="g-entry__name">
          {kind && <Emblem {...kind} small />}
          <strong className="g-entry__title" id={id}>
            {title}
          </strong>
          {meta && <span className="g-entry__meta">{meta}</span>}
          {badges}
        </div>
        {actions && <div className="g-entry__actions">{actions}</div>}
      </div>
      {description && <p className="g-entry__text">{description}</p>}
      {children && <div className="g-entry__more">{children}</div>}
    </li>
  );
}
