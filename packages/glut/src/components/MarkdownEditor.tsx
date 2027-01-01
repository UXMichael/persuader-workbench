import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { classes } from "../classes.ts";
import { useLabels } from "../labels.ts";
import { Button } from "./Button.tsx";
import { Textarea, type ControlProps, type TextareaProps } from "./Field.tsx";
import { Icon } from "./Icon.tsx";
import { editMarkdown, type MarkdownAction } from "./markdown.ts";
import { Segment } from "./Segment.tsx";

export interface MarkdownEditorLabels extends Record<MarkdownAction, string> {
  /** Names the buttons for screen readers. */
  format: string;
  /** Names the choice between `write` and `preview`. */
  view: string;
  write: string;
  preview: string;
  /** In the preview of a text without words. */
  empty: string;
}

const ENGLISH: MarkdownEditorLabels = {
  format: "Format",
  bold: "Bold",
  italic: "Italic",
  heading: "Heading",
  list: "List",
  numbers: "Numbered list",
  tasks: "Checklist",
  quote: "Quote",
  code: "Code",
  link: "Link",
  view: "View",
  write: "Write",
  preview: "Preview",
  empty: "Nothing is written here yet.",
};

const PATHS: Record<MarkdownAction, string> = {
  bold: "M6 4h4.6a3 3 0 0 1 0 6H6zM6 10h5.4a3 3 0 0 1 0 6H6z",
  italic: "M8.5 4h6M5.5 16h6M11.8 4 8.2 16",
  heading: "M5 4v12M15 4v12M5 10h10",
  list: "M4 5.5v.1M4 10v.1M4 14.5v.1M7.5 5.5H17M7.5 10H17M7.5 14.5H17",
  numbers: "M3 4.2 4.5 3.5v4M3 12.3c.3-1 2.4-1 2.2.3-.1.8-1.4 1.6-2.2 2.9h2.4M8.5 5.5H17M8.5 14.5H17",
  tasks: "m3 5.5 1.3 1.3L6.8 4M3 14l1.3 1.3 2.5-2.8M9.5 5.5H17M9.5 14H17",
  quote: "M4 4v12M8 6h9M8 10h9M8 14h5",
  code: "m7 6-4 4 4 4M13 6l4 4-4 4",
  link: "M8.5 11.5a3 3 0 0 0 4.3 0l2.9-2.9a3 3 0 0 0-4.3-4.3l-1 1M11.5 8.5a3 3 0 0 0-4.3 0l-2.9 2.9a3 3 0 0 0 4.3 4.3l1-1",
};
const ACTIONS = Object.keys(PATHS) as MarkdownAction[];
/** With Ctrl, or Cmd on a Mac. */
const KEYS: Partial<Record<string, MarkdownAction>> = { b: "bold", i: "italic", k: "link" };

export interface MarkdownEditorProps extends ControlProps, Pick<TextareaProps, "rows" | "maxLength" | "placeholder" | "autoFocus"> {
  value: string;
  onChange: (value: string) => void;
  /** Draws the text. The component brings no renderer, because the application has to decide what it trusts. */
  preview: (text: string) => ReactNode;
  /** What is shown first; without it the preview when there is a text. */
  start?: "write" | "preview";
  /** Only shows the text. */
  readOnly?: boolean;
  labels?: Partial<MarkdownEditorLabels>;
  className?: string;
}

/** Writes Markdown, with buttons for those who do not know it by heart, and shows how it will look. */
export function MarkdownEditor(props: MarkdownEditorProps) {
  const { value, onChange, preview, start, readOnly = false, labels: own, className, ...control } = props;
  const labels = useLabels("markdownEditor", ENGLISH, own);
  const isEmpty = value.trim() === "";
  const [view, setView] = useState(start ?? (isEmpty ? "write" : "preview"));
  const area = useRef<HTMLTextAreaElement>(null);
  /** What to select once the changed text is there. */
  const selection = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (!selection.current) return;
    area.current?.setSelectionRange(...selection.current);
    selection.current = null;
  });
  const shown = readOnly ? "preview" : view;

  const act = (action: MarkdownAction) => {
    const text = area.current;
    if (!text) return;
    const edit = editMarkdown(action, text.value, text.selectionStart, text.selectionEnd);
    text.focus();
    text.setSelectionRange(edit.from, edit.to);
    // Deprecated, but the only way to change the text so that the browser can undo it.
    const done = document.execCommand?.(edit.insert === "" ? "delete" : "insertText", false, edit.insert);
    if (done) {
      text.setSelectionRange(edit.start, edit.end);
      return;
    }
    selection.current = [edit.start, edit.end];
    onChange(text.value.slice(0, edit.from) + edit.insert + text.value.slice(edit.to));
  };
  const press = (event: KeyboardEvent) => {
    const action = KEYS[event.key.toLowerCase()];
    if (!action || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    event.preventDefault();
    act(action);
  };

  return (
    <div className={classes("g-markdown", className)}>
      {!readOnly && (
        <div className="g-markdown__bar">
          <Segment
            small
            label={labels.view}
            options={[
              { value: "write", label: labels.write },
              { value: "preview", label: labels.preview },
            ]}
            value={shown}
            onChange={setView}
          />
          {shown === "write" && (
            <div className="g-markdown__actions" role="group" aria-label={labels.format}>
              {ACTIONS.map((action) => (
                <Button
                  key={action}
                  small
                  variant="ghost"
                  title={labels[action]}
                  aria-label={labels[action]}
                  icon={
                    <Icon>
                      <path d={PATHS[action]} />
                    </Icon>
                  }
                  // The text keeps its focus and selection.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => act(action)}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {/* Only hidden in the preview, so that it keeps what can be undone. */}
      <Textarea
        {...control}
        ref={area}
        code
        hidden={shown !== "write"}
        readOnly={readOnly}
        value={value}
        onChange={({ target }) => onChange(target.value)}
        onKeyDown={press}
      />
      {shown === "preview" &&
        (isEmpty ? <p className="g-markdown__empty">{labels.empty}</p> : <div className="g-markdown__text">{preview(value)}</div>)}
    </div>
  );
}
