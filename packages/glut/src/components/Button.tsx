import { useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { classes } from "../classes.ts";
import { DoneIcon, WarningIcon } from "./Icon.tsx";

export interface ButtonProps extends ComponentProps<"button"> {
  /** At most one primary button per area. */
  variant?: "primary" | "secondary" | "ghost" | "danger";
  /**
   * What happens, shown by the shape. `start` is a pill and brings something into being: create, add, send, run.
   * Without a purpose the corners are slightly rounded: it changes, saves, opens or cancels.
   * `remove` has sharp corners and red text: it deletes, disconnects or ends something. `danger` implies it.
   */
  purpose?: "start" | "remove";
  /** An `Icon` in front of the text. */
  icon?: ReactNode;
  /**
   * 32, 40, 48 or 56 px high. `sm` is for toolbars, tables and lists, `lg` for the main action of a page and for touch,
   * `xl` for the one action that a start page or an empty page begins with. Fields have only `sm` and `md`.
   */
  size?: "sm" | "md" | "lg" | "xl";
  /** The same as `size="sm"`. */
  small?: boolean;
  /**
   * How the action is going. `loading` keeps the focus and the width, `success` and `error` replace the icon. Only after
   * an `error` it can be clicked again; take `success` away after about two seconds. The text
   * has to say it, too: "Importing …", "Imported", "Try again". Next to an error stands what happened.
   */
  state?: "loading" | "success" | "error";
}

/**
 * Starts an action. The width follows the text. It submits a form only with `type="submit"`.
 * With `aria-pressed` it stays on until it is pressed again; use `secondary` or `ghost` for that and keep the text.
 */
export function Button(props: ButtonProps) {
  const { variant = "secondary", purpose, icon, small, size = small ? "sm" : "md", state, className, style, onClick, children, ...rest } = props;
  const loading = state === "loading";
  const resting = loading || state === "success";
  // The width at the last click, so that a shorter text such as "Importing …" does not make the button jump.
  const [width, setWidth] = useState<number>();
  const click = (event: MouseEvent<HTMLButtonElement>) => {
    if (resting) {
      event.preventDefault(); // a submit button would send the form again
      return;
    }
    if (state === undefined) setWidth(event.currentTarget.offsetWidth);
    onClick?.(event);
  };
  return (
    <button
      type="button"
      {...rest}
      className={classes(
        "g-btn",
        `g-btn--${variant}`,
        purpose && `g-btn--${purpose}`,
        size !== "md" && `g-btn--${size}`,
        (state === "success" || state === "error") && `g-btn--${state}`,
        className,
      )}
      style={state && width ? { minWidth: width, ...style } : style}
      onClick={click}
      {...(resting && { "aria-busy": loading, "aria-disabled": true })}
    >
      {state === "success" ? <DoneIcon /> : state === "error" ? <WarningIcon /> : icon}
      {children}
    </button>
  );
}
