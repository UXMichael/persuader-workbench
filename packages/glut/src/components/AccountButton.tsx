import type { ComponentProps } from "react";
import { classes } from "../classes.ts";
import { PersonIcon } from "./Icon.tsx";

export interface AccountButtonProps extends Omit<ComponentProps<"button">, "children" | "type"> {
  /** Who is signed in, or a few words such as "Not signed in". */
  name: string;
  /** Says it in full, for screen readers and as a tooltip: "Signed in as Ada at example.com". */
  label: string;
  /** Nobody is signed in, or it is not known who. */
  off?: boolean;
}

/** Who is signed in, for the right end of a bar that is always there; as high as a small button. */
export function AccountButton({ name, label, off, className, ...rest }: AccountButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={classes("g-account", off && "g-account--off", className)}
      aria-label={label}
      title={label}
    >
      <span className="g-account__sign" aria-hidden="true">
        <PersonIcon />
      </span>
      <span className="g-account__name">{name}</span>
    </button>
  );
}
