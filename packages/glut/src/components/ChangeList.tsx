import { useEffect, useRef, type ComponentProps } from "react";
import { useLabels } from "../labels.ts";
import { Badge } from "./Badge.tsx";
import { Checkbox } from "./Field.tsx";
import { FileActions, FileList } from "./FileList.tsx";

export type ChangeKind = "added" | "changed" | "deleted";

export interface ChangeListItem {
  /** Usually a path. Names the change in `selected`. */
  name: string;
  kind: ChangeKind;
}

export interface ChangeListLabels extends Record<ChangeKind, string> {
  /** The checkbox for all changes. */
  all: (selected: number, total: number) => string;
}

const LABELS: ChangeListLabels = {
  added: "New",
  changed: "Changed",
  deleted: "Deleted",
  all: (selected, total) => `${selected} of ${total} selected`,
};

const TONES = { added: "ok", changed: "info", deleted: "danger" } as const;

export interface ChangeListProps extends Omit<ComponentProps<"ul">, "onSelect" | "children"> {
  items: ChangeListItem[];
  /** The names of the chosen changes. */
  selected: ReadonlySet<string>;
  onSelect: (selected: Set<string>) => void;
  disabled?: boolean;
  labels?: Partial<ChangeListLabels>;
}

/** Changes to choose from before they are carried out, for example uploaded or committed. */
export function ChangeList({ items, selected, onSelect, disabled, labels, ...props }: ChangeListProps) {
  const text = useLabels("changeList", LABELS, labels);
  const all = useRef<HTMLInputElement>(null);
  const count = items.filter(({ name }) => selected.has(name)).length;
  const some = count > 0 && count < items.length;
  // There is no attribute for it.
  useEffect(() => {
    if (all.current) all.current.indeterminate = some;
  }, [some]);
  const toggle = (name: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(name);
    else next.delete(name);
    onSelect(next);
  };
  return (
    <div>
      <Checkbox
        ref={all}
        disabled={disabled}
        checked={items.length > 0 && count === items.length}
        onChange={({ target }) => onSelect(new Set(target.checked ? items.map(({ name }) => name) : []))}
      >
        {text.all(count, items.length)}
      </Checkbox>
      <FileList {...props}>
        {items.map(({ name, kind }) => (
          <li key={name}>
            <FileActions
              name={
                <Checkbox
                  disabled={disabled}
                  checked={selected.has(name)}
                  onChange={({ target }) => toggle(name, target.checked)}
                >
                  {name}
                </Checkbox>
              }
            >
              <Badge tone={TONES[kind]}>{text[kind]}</Badge>
            </FileActions>
          </li>
        ))}
      </FileList>
    </div>
  );
}
