import type { ComponentProps } from "react";
import { classes } from "../classes.ts";
import { GlobeIcon } from "./Icon.tsx";

export interface LanguageOption {
  value: string;
  /** The name of the language in itself, so that everybody finds theirs. */
  label: string;
  /** The code of the language that `label` is written in. */
  lang?: string;
}

export interface LanguageSelectProps extends Omit<ComponentProps<"select">, "value" | "onChange" | "children"> {
  /** Names the choice for screen readers and as a tooltip. */
  label: string;
  /** What the closed box shows next to the globe, such as "DE". */
  short: string;
  options: readonly LanguageOption[];
  value: string;
  onChange: (value: string) => void;
}

/**
 * The language of the interface, for a bar that is always there: a globe and the short name, as high as
 * a small button. The list is that of the system and shows the full names.
 */
export function LanguageSelect(props: LanguageSelectProps) {
  const { label, short, options, value, onChange, className, ...rest } = props;
  return (
    <span className={classes("g-language", className)} title={label}>
      <GlobeIcon />
      <span aria-hidden="true">{short}</span>
      {/* It lies invisible over the rest: so the box stays small, however long the names are. */}
      <select {...rest} aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value} lang={option.lang}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}
