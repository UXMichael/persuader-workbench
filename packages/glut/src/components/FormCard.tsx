import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { classes } from "../classes.ts";
import { useLabels } from "../labels.ts";
import { Badge, type BadgeProps } from "./Badge.tsx";
import { BarChart } from "./BarChart.tsx";
import { Button } from "./Button.tsx";
import { Checkbox, Field, FieldError, Input, Radio, Select, Textarea } from "./Field.tsx";
import { Stat, StatGroup } from "./Stat.tsx";

export interface FormOption {
  value: string;
  label: string;
}

/** What the reader needs to know for the answer. */
export type FormInfo =
  | { type: "text"; text: string }
  | { type: "stat"; label: string; value: string; note?: string }
  | { type: "chart"; label: string; bars: readonly { label: string; value: number }[] };

/** What the reader fills in. `id` names the answer. */
export type FormInput = { id: string; label: string } & (
  | { type: "line" | "lines"; value?: string; placeholder?: string; required?: boolean; maxLength?: number }
  | { type: "number"; value?: string; placeholder?: string; required?: boolean }
  /** `value` such as `2027-03-31`. */
  | { type: "day"; value?: string; required?: boolean }
  | { type: "check"; value?: boolean }
  | { type: "choice"; options: readonly FormOption[]; value?: readonly string[]; multiple?: boolean; required?: boolean }
);
export type FormPart = FormInfo | FormInput;

/** What is in the fields: texts, also of numbers and days, whether a box is checked, the chosen values. */
export type FormDraft = Record<string, string | boolean | readonly string[]>;
/** The answers by `id`. What has been left empty is missing; a box always has its answer. */
export type FormValues = Record<string, string | number | boolean | readonly string[]>;

export interface FormCardLabels {
  submit: string;
  dismiss: string;
  optional: string;
  /** To take back a choice that is not needed. */
  none: string;
  /** In a list, before something is chosen. */
  choose: string;
  missing: string;
  missingChoice: string;
  notNumber: string;
  notDay: string;
}

const ENGLISH: FormCardLabels = {
  submit: "Send answer",
  dismiss: "Do not answer",
  optional: "optional",
  none: "No answer",
  choose: "Choose…",
  missing: "Fill this in.",
  missingChoice: "Choose something.",
  notNumber: "Enter a number.",
  notDay: "Enter a whole date.",
};

export interface FormCardProps {
  /** Names the form for screen readers. */
  label: string;
  title: string;
  /** What kind of question this is, e.g. "Question". */
  kind?: string;
  tone?: BadgeProps["tone"];
  /** In the order in which they are shown. Each `id` is there only once. */
  parts: readonly FormPart[];
  note?: ReactNode;
  onSubmit: (values: FormValues) => void;
  /** Offers to close the form without an answer. */
  onDismiss?: () => void;
  /** What was in the fields before, to go on with it. */
  draft?: FormDraft;
  /** All that is in the fields, after each change. */
  onDraft?: (draft: FormDraft) => void;
  /** Numbers of a chart for the reader. */
  format?: (value: number) => string;
  /** Milliseconds until the buttons work, see `Approval`. */
  delay?: number;
  labels?: Partial<FormCardLabels>;
  className?: string;
}

/** A single choice with more options than this is a list to open. */
const MAX_RADIOS = 7;

const isInput = (part: FormPart): part is FormInput => "id" in part;
const firstOf = (part: FormInput) => part.value ?? (part.type === "check" ? false : part.type === "choice" ? [] : "");

/** Key figures that follow each other stand side by side. */
function grouped(parts: readonly FormPart[]): (FormPart | Extract<FormPart, { type: "stat" }>[])[] {
  const groups: (FormPart | Extract<FormPart, { type: "stat" }>[])[] = [];
  for (const part of parts) {
    const last = groups.at(-1);
    if (part.type !== "stat") groups.push(part);
    else if (Array.isArray(last)) last.push(part);
    else groups.push([part]);
  }
  return groups;
}

/**
 * Asks for several things at once, with what the reader needs to know for it: texts, key figures, a simple chart. The
 * parts are data, so that a program can write them; all texts are shown as they are. Like `Approval` it takes no
 * focus. Give every form its own `key`.
 */
export function FormCard(props: FormCardProps) {
  const { label, title, kind, tone, parts, note, onSubmit, onDismiss, onDraft, delay = 500 } = props;
  const { format = (value: number) => value.toLocaleString() } = props;
  const words = useLabels("formCard", ENGLISH, props.labels);
  const name = useId();
  const controls = useRef(new Map<string, HTMLElement>());
  const inputs = parts.filter(isInput);
  const [draft, setDraft] = useState<FormDraft>(() =>
    Object.fromEntries(inputs.map((part) => [part.id, props.draft?.[part.id] ?? firstOf(part)])),
  );
  /** Only after an attempt to send it, then until each is right. */
  const [checked, setChecked] = useState(false);
  const [armed, setArmed] = useState(delay === 0);
  useEffect(() => {
    const timer = setTimeout(() => setArmed(true), delay);
    return () => clearTimeout(timer);
  }, [delay]);

  const change = (id: string, value: FormDraft[string]) => {
    const next = { ...draft, [id]: value };
    setDraft(next);
    onDraft?.(next);
  };
  const problemOf = (part: FormInput): string | null => {
    if (part.type === "check") return null;
    const value = draft[part.id] as string | readonly string[];
    const isEmpty = typeof value === "string" ? value.trim() === "" : value.length === 0;
    // The browser says nothing else about what it does not understand, and gives an empty text.
    const control = controls.current.get(part.id);
    const isBroken = control instanceof HTMLInputElement && control.validity.badInput;
    if (part.type === "number" && (isBroken || (!isEmpty && !Number.isFinite(Number(value))))) return words.notNumber;
    if (part.type === "day" && (isBroken || (!isEmpty && !/^\d{4}-\d\d-\d\d$/.test(value as string)))) return words.notDay;
    if (!part.required || !isEmpty) return null;
    return part.type === "choice" ? words.missingChoice : words.missing;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!armed) return;
    const wrong = inputs.find((part) => problemOf(part) !== null);
    if (wrong) {
      setChecked(true);
      controls.current.get(wrong.id)?.focus();
      return;
    }
    const values: FormValues = {};
    for (const { id, type } of inputs) {
      const value = draft[id]!;
      if (typeof value === "string" ? value.trim() === "" : typeof value === "object" && value.length === 0) continue;
      values[id] = type === "number" ? Number(value) : value;
    }
    onSubmit(values);
  };

  const keep = (id: string) => (element: HTMLElement | null) => {
    if (element) controls.current.set(id, element);
    else controls.current.delete(id);
  };
  const drawInput = (part: FormInput): ReactNode => {
    const { id } = part;
    if (part.type === "check") {
      return (
        <Checkbox key={id} checked={draft[id] === true} onChange={({ target }) => change(id, target.checked)}>
          <span className="g-form__text">{part.label}</span>
        </Checkbox>
      );
    }
    const error = checked ? problemOf(part) : null;
    const heading = (
      <span className="g-form__text">
        {part.label}
        {!part.required && <span className="g-form__optional"> ({words.optional})</span>}
      </span>
    );
    if (part.type === "choice") {
      const chosen = draft[id] as readonly string[];
      if (!part.multiple && part.options.length > MAX_RADIOS) {
        return (
          <Field key={id} label={heading} error={error}>
            {(control) => (
              <Select
                {...control}
                ref={keep(id)}
                aria-required={part.required}
                value={chosen[0] ?? ""}
                onChange={({ target }) => change(id, target.value === "" ? [] : [target.value])}
              >
                <option value="">{part.required ? words.choose : words.none}</option>
                {part.options.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        );
      }
      const Box = part.multiple ? Checkbox : Radio;
      return (
        <fieldset key={id} className="g-form__choice" aria-describedby={error ? `${name}-${id}` : undefined}>
          <legend>{heading}</legend>
          {part.options.map(({ value, label }, index) => (
            <Box
              key={value}
              ref={index === 0 ? keep(id) : undefined}
              name={`${name}-${id}-choice`}
              aria-invalid={error ? true : undefined}
              checked={chosen.includes(value)}
              onChange={({ target }) =>
                change(
                  id,
                  !part.multiple
                    ? [value]
                    : part.options
                        .map((option) => option.value)
                        .filter((other) => (other === value ? target.checked : chosen.includes(other))),
                )
              }
            >
              <span className="g-form__text">{label}</span>
            </Box>
          ))}
          {!part.multiple && !part.required && (
            <Radio name={`${name}-${id}-choice`} checked={chosen.length === 0} onChange={() => change(id, [])}>
              {words.none}
            </Radio>
          )}
          {error && <FieldError id={`${name}-${id}`}>{error}</FieldError>}
        </fieldset>
      );
    }
    const value = draft[id] as string;
    return (
      <Field key={id} label={heading} error={error}>
        {(control) =>
          part.type === "lines" ? (
            <Textarea
              {...control}
              ref={keep(id)}
              rows={4}
              maxLength={part.maxLength}
              placeholder={part.placeholder}
              aria-required={part.required}
              value={value}
              onChange={({ target }) => change(id, target.value)}
            />
          ) : (
            <Input
              {...control}
              ref={keep(id)}
              className={part.type === "line" ? undefined : "g-form__short"}
              type={({ line: "text", number: "number", day: "date" } as const)[part.type]}
              step={part.type === "number" ? "any" : undefined}
              max={part.type === "day" ? "9999-12-31" : undefined}
              maxLength={part.type === "line" ? part.maxLength : undefined}
              placeholder={part.type === "day" ? undefined : part.placeholder}
              autoComplete="off"
              aria-required={part.required}
              value={value}
              onChange={({ target }) => change(id, target.value)}
            />
          )
        }
      </Field>
    );
  };

  return (
    <form className={classes("g-form", props.className)} aria-label={label} noValidate onSubmit={submit}>
      <div className="g-approval__head" role="alert">
        {kind && <Badge tone={tone}>{kind}</Badge>}
        <h3 className="g-approval__title">{title}</h3>
      </div>
      <div className="g-form__parts">
        {grouped(parts).map((part, index) => {
          if (Array.isArray(part)) {
            return (
              <StatGroup key={index}>
                {part.map(({ label, value, note }, index) => (
                  <Stat key={index} small label={label} value={value} note={note} />
                ))}
              </StatGroup>
            );
          }
          if (isInput(part)) return drawInput(part);
          if (part.type === "text") return <p key={index} className="g-form__note">{part.text}</p>;
          return part.type === "chart" ? (
            <figure key={index} className="g-form__chart">
              <figcaption aria-hidden>{part.label}</figcaption>
              <BarChart
                label={part.label}
                format={format}
                bars={part.bars.map(({ label, value }, index) => ({ key: String(index), tick: label, value }))}
              />
            </figure>
          ) : null;
        })}
      </div>
      {note && <p className="g-approval__note">{note}</p>}
      <div className="g-approval__actions">
        <Button type="submit" variant="primary" disabled={!armed}>
          {words.submit}
        </Button>
        {onDismiss && (
          <Button disabled={!armed} onClick={onDismiss}>
            {words.dismiss}
          </Button>
        )}
      </div>
    </form>
  );
}
