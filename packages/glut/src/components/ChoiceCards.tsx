import { useId, type ReactNode } from "react";
import { accentClass } from "../accent.ts";
import { classes } from "../classes.ts";
import { Emblem, type KindMark } from "./Emblem.tsx";

export interface ChoiceCard<Value extends string | number> {
  value: Value;
  title: string;
  /** What choosing it means, in one or two sentences. */
  detail?: ReactNode;
  /** What kind of thing it is. */
  kind?: KindMark;
  /** Something short beside the title, such as a `Badge`. */
  badge?: ReactNode;
  disabled?: boolean;
}

export interface ChoiceCardsProps<Value extends string | number> {
  /** The question, shown above the cards. */
  label: string;
  options: readonly ChoiceCard<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
}

/** One of several options that need an explanation, such as a template. For short words there is `Segment`. */
export function ChoiceCards<Value extends string | number>({ label, options, value, onChange }: ChoiceCardsProps<Value>) {
  const name = useId();
  return (
    <fieldset className="g-choice-cards">
      <legend>{label}</legend>
      <div className="g-choice-cards__list">
        {options.map((option, index) => {
          const id = `${name}-${index}`;
          return (
            <label key={option.value} className={classes("g-choice-card", accentClass(option.kind?.accent))}>
              <input
                type="radio"
                className="g-check"
                name={name}
                checked={option.value === value}
                disabled={option.disabled}
                aria-labelledby={`${id}-title`}
                aria-describedby={option.detail ? `${id}-detail` : undefined}
                onChange={() => onChange(option.value)}
              />
              {option.kind && <Emblem {...option.kind} small />}
              <span className="g-choice-card__text">
                <span className="g-choice-card__head">
                  <span id={`${id}-title`} className="g-choice-card__title">
                    {option.title}
                  </span>
                  {option.badge}
                </span>
                {option.detail && (
                  <span id={`${id}-detail`} className="g-choice-card__detail">
                    {option.detail}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
