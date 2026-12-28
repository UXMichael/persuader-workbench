import type { ComponentProps, ReactNode } from "react";
import { accentClass, type Accent } from "../accent.ts";
import { classes } from "../classes.ts";

export interface TextLinkProps extends ComponentProps<"button"> {
  /** The color of the kind of thing it leads to. */
  accent?: Accent;
  /** An `Icon` in front of the text. */
  icon?: ReactNode;
}

/** Leads to another page of the application without an address. It looks like a link, because it changes nothing. */
export function TextLink({ accent, icon, className, children, ...props }: TextLinkProps) {
  return (
    <button type="button" className={classes("g-link", accentClass(accent), className)} {...props}>
      {icon}
      {children}
    </button>
  );
}
