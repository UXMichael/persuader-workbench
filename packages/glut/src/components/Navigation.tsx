import { useId, type ReactNode } from "react";
import { useLabels } from "../labels.ts";
import type { Choice } from "./Segment.tsx";

export interface NavBarItem<Value extends string | number> extends Choice<Value> {
  /** An area with an address of its own becomes a link. */
  href?: string;
}

export interface NavBarProps<Value extends string | number> {
  /** The name of the application. */
  brand: ReactNode;
  /** Names the navigation for screen readers. */
  label: string;
  items?: readonly NavBarItem<Value>[];
  /** The current area. */
  value?: Value | null;
  /** For items without `href`. */
  onChange?: (value: Value) => void;
  /** More content to the right of the items. */
  children?: ReactNode;
}

/** The areas of a bar; nothing without any. */
function Links<Value extends string | number>(props: Omit<NavBarProps<Value>, "brand" | "children">) {
  const { label, items = [], value, onChange } = props;
  if (items.length === 0) return null;
  return (
    <nav className="g-nav__links" aria-label={label}>
      {items.map((item) => {
        const current = item.value === value ? "page" : undefined;
        return item.href === undefined ? (
          <button
            type="button"
            key={item.value}
            className="g-nav__link"
            aria-current={current}
            onClick={() => onChange?.(item.value)}
          >
            {item.label}
          </button>
        ) : (
          <a key={item.value} href={item.href} aria-current={current}>
            {item.label}
          </a>
        );
      })}
    </nav>
  );
}

/** The bar at the top, with the name of the application and its areas. */
export function NavBar<Value extends string | number>({ brand, children, ...links }: NavBarProps<Value>) {
  return (
    <header className="g-nav">
      <span className="g-nav__brand">{brand}</span>
      <Links {...links} />
      {children}
    </header>
  );
}

export interface ContextBarProps<Value extends string | number> extends Omit<NavBarProps<Value>, "brand"> {
  /** The thing in front, such as an open folder or a customer. */
  title: string;
  /** What it belongs to, next to the title. */
  detail?: ReactNode;
}

/** A bar below the `NavBar` with the areas of the one thing that is in front. */
export function ContextBar<Value extends string | number>(props: ContextBarProps<Value>) {
  const { title, detail, children, ...links } = props;
  return (
    <div className="g-context">
      <div className="g-context__name">
        <strong className="g-context__title" title={title}>
          {title}
        </strong>
        {detail && <span className="g-context__detail">{detail}</span>}
      </div>
      <Links {...links} />
      {children && <div className="g-context__actions">{children}</div>}
    </div>
  );
}

export interface SideNavItem<Value extends string | number> extends Choice<Value> {
  /** How many mistakes the section has; shown when there are any. */
  errors?: number;
  /** The topic of the section. Neighbors with the same one share a heading. */
  group?: string;
}

export interface SideNavLabels {
  /** Reads the number of mistakes aloud. */
  errors: (count: number) => string;
}

const LABELS: SideNavLabels = {
  errors: (count) => (count === 1 ? "1 error" : `${count} errors`),
};

export interface SideNavProps<Value extends string | number> {
  items: readonly SideNavItem<Value>[];
  /** The current section; null when none is, for example while searching. */
  value: Value | null;
  onChange: (value: Value) => void;
  labels?: Partial<SideNavLabels>;
}

/** The sections of an area, on request below headings. Put it into a `<nav>` with a name. */
export function SideNav<Value extends string | number>(props: SideNavProps<Value>) {
  const { items, value, onChange } = props;
  const id = useId();
  const labels = useLabels("sideNav", LABELS, props.labels);

  const groups: { name: string | undefined; items: SideNavItem<Value>[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }

  const entry = (item: SideNavItem<Value>) => (
    <li key={item.value}>
      <button
        type="button"
        aria-current={item.value === value ? "page" : undefined}
        onClick={() => onChange(item.value)}
      >
        {item.label}
        {!!item.errors && (
          <span className="g-count" role="img" aria-label={labels.errors(item.errors)}>
            {item.errors}
          </span>
        )}
      </button>
    </li>
  );

  return (
    <ul className="g-sidenav">
      {groups.map(({ name, items }, index) =>
        name === undefined ? (
          items.map(entry)
        ) : (
          <li key={`group ${name}`} className="g-sidenav__group">
            <span className="g-sidenav__title" id={`${id}-${index}`}>
              {name}
            </span>
            <ul className="g-sidenav" aria-labelledby={`${id}-${index}`}>
              {items.map(entry)}
            </ul>
          </li>
        ),
      )}
    </ul>
  );
}
