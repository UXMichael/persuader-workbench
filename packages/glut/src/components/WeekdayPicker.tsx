import { useId } from "react";
import { classes } from "../classes.ts";
import { FieldError } from "./Field.tsx";

export interface WeekdayPickerProps {
  /** The question, shown above the days. */
  label: string;
  /** From 1 (Monday) to 7 (Sunday). */
  value: readonly number[];
  /** The days in their order. */
  onChange: (days: number[]) => void;
  /** Of the names, such as `de`; that of the browser by default. */
  language?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** The name of a day of the week, 1 is Monday. */
export const weekdayName = (day: number, style: "long" | "short", language?: string) =>
  // The first of January 2024 was a Monday.
  new Intl.DateTimeFormat(language, { weekday: style, timeZone: "UTC" }).format(Date.UTC(2024, 0, day));

/** Some days of the week, such as those on which something repeats. */
export function WeekdayPicker(props: WeekdayPickerProps) {
  const { label, value, onChange, language, hint, error, disabled } = props;
  const id = useId();
  return (
    <fieldset
      className={classes("g-weekdays", error !== undefined && "g-weekdays--wrong")}
      disabled={disabled}
      aria-describedby={(error ?? hint) !== undefined ? id : undefined}
    >
      <legend>{label}</legend>
      <div className="g-weekdays__list">
        {DAYS.map((day) => (
          <label key={day} className="g-weekdays__day">
            <input
              type="checkbox"
              checked={value.includes(day)}
              aria-label={weekdayName(day, "long", language)}
              onChange={({ target }) =>
                onChange(DAYS.filter((one) => (one === day ? target.checked : value.includes(one))))
              }
            />
            <span aria-hidden>{weekdayName(day, "short", language)}</span>
          </label>
        ))}
      </div>
      {error !== undefined ? (
        <FieldError id={id}>{error}</FieldError>
      ) : (
        hint && (
          <span id={id} className="g-hint">
            {hint}
          </span>
        )
      )}
    </fieldset>
  );
}
