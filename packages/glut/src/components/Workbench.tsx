import type { ComponentProps, ReactNode } from "react";
import { classes } from "../classes.ts";
import { useLabels } from "../labels.ts";

export interface WorkbenchProps extends Omit<ComponentProps<"section">, "title"> {
  /** At the left of the bar on top, for example the name of the application. */
  title: string;
  /** At the right of the bar, for example who is signed in. */
  detail?: ReactNode;
}

/** A screen with icons and windows, after the desktops of the late eighties. It fills the height it gets. */
export function Workbench({ title, detail, className, children, ...rest }: WorkbenchProps) {
  return (
    <section className={classes("g-workbench", className)} aria-label={title} {...rest}>
      <header className="g-workbench__bar">
        <span className="g-workbench__title">{title}</span>
        {detail && <span className="g-workbench__detail">{detail}</span>}
      </header>
      <div className="g-workbench__screen">{children}</div>
    </section>
  );
}

/** The icons of a `Workbench`, side by side. */
export function WorkbenchIcons({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={classes("g-workbench__icons", className)} {...props} />;
}

export interface WorkbenchIconProps {
  label: string;
  /** Usually a `PixelArt`. It swaps its colors while the icon is pointed at. */
  picture: ReactNode;
  /** One short line below the label, for example a number. */
  detail?: ReactNode;
  onOpen: () => void;
}

/** Opens a page or a window with one click. */
export function WorkbenchIcon({ label, picture, detail, onOpen }: WorkbenchIconProps) {
  return (
    <li>
      <button type="button" className="g-workbench__icon" onClick={onOpen}>
        {picture}
        <span className="g-workbench__label">{label}</span>
        {detail && <span className="g-workbench__note">{detail}</span>}
      </button>
    </li>
  );
}

export interface WorkbenchWindowLabels {
  /** The name of the gadget that closes the window. */
  close: string;
}

const LABELS: WorkbenchWindowLabels = { close: "Close" };

export interface WorkbenchWindowProps extends Omit<ComponentProps<"section">, "title"> {
  title: string;
  /** Without it the window has no gadget to close it. */
  onClose?: () => void;
  labels?: Partial<WorkbenchWindowLabels>;
}

/** A window on a `Workbench`. It is as high as its content; when there is no room, the content scrolls. */
export function WorkbenchWindow(props: WorkbenchWindowProps) {
  const { title, onClose, labels, className, children, ...rest } = props;
  const { close } = useLabels("workbenchWindow", LABELS, labels);
  return (
    <section className={classes("g-workbench__window", className)} aria-label={title} {...rest}>
      <header className="g-workbench__head">
        {onClose && (
          <button type="button" className="g-workbench__close" aria-label={close} title={close} onClick={onClose} />
        )}
        <h2 className="g-workbench__name">{title}</h2>
      </header>
      <div className="g-workbench__body">{children}</div>
    </section>
  );
}
