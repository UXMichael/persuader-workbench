import type { ComponentProps, ReactNode } from "react";
import { classes } from "../classes.ts";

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
  /** 32 px high instead of 40, for toolbars, tables and lists. */
  small?: boolean;
}

/**
 * Starts an action. There are two heights, and the width follows the text. It submits a form only with `type="submit"`.
 */
export function Button({ variant = "secondary", purpose, icon, small, className, children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={classes("g-btn", `g-btn--${variant}`, purpose && `g-btn--${purpose}`, small && "g-btn--sm", className)}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
